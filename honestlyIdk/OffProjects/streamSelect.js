const fs = require("fs");

// Exact k-th smallest (0-indexed) over a replayable stream of numbers, using
// roughly O(sqrt(n)) memory instead of O(n).
//
// One pass can't do exact selection without ~n memory (Munro & Paterson 1980),
// so this makes two passes over the source (very rarely four):
//   pass 1: reservoir-sample `sampleSize` values and count n
//   pass 2: sort the sample, pick lo/hi that bracket rank k with high
//           probability, stream again keeping only lo < x < hi and just
//           counting everything else. Then select within that small slice.
// If the bracket misses (about 1e-4 chance), resample and go again.
//
// `source()` must return a fresh iterable (sync or async) of chunks, each an
// array-like of numbers, and must yield the same values in the same order on
// every call. NaN is not supported.
const streamSelect = async (source, k, { sampleSize = 1 << 18, sigmas = 4 } = {}) => {
    for (;;) {
        // ---- pass 1: reservoir sample (Li's Algorithm L) and count ----
        const sample = new Float64Array(sampleSize);
        let n = 0;
        let first;
        let w = Math.exp(Math.log(1 - Math.random()) / sampleSize);
        let next = sampleSize + Math.floor(Math.log(1 - Math.random()) / Math.log(1 - w));
        for await (const chunk of source()) {
            for (let i = 0; i < chunk.length; i++) {
                if (n < sampleSize) sample[n] = chunk[i];
                else if (n === next) {
                    sample[Math.floor(Math.random() * sampleSize)] = chunk[i];
                    w *= Math.exp(Math.log(1 - Math.random()) / sampleSize);
                    next += Math.floor(Math.log(1 - Math.random()) / Math.log(1 - w)) + 1;
                }
                if (n === 0) first = chunk[i];
                n++;
            }
        }
        if (!(k >= 0 && k < n)) throw new RangeError(`k=${k} out of range for n=${n}`);
        if (n <= sampleSize) return selectInPlace(sample.subarray(0, n), k);

        // ---- pick a bracket [lo, hi] around rank k from the sorted sample ----
        sample.sort();
        const p = k / n;
        const center = p * sampleSize;
        const spread = Math.max(sigmas * Math.sqrt(sampleSize * p * (1 - p)), 8);
        const loIdx = Math.floor(center - spread);
        const hiIdx = Math.ceil(center + spread);
        const lo = loIdx < 0 ? -Infinity : sample[loIdx];
        const hi = hiIdx >= sampleSize ? Infinity : sample[hiIdx];

        // ---- pass 2: count outside the bracket, keep inside ----
        let below = 0;
        let eqLo = 0;
        let eqHi = 0;
        let seen = 0;
        const mid = [];
        for await (const chunk of source()) {
            for (let i = 0; i < chunk.length; i++) {
                const x = chunk[i];
                if (x < lo) below++;
                else if (x > hi);
                else if (x === lo) eqLo++;
                else if (x === hi) eqHi++;
                else mid.push(x);
                if (seen === 0 && x !== first) throw new Error("source is not replayable (pass 2 started with a different value)");
                seen++;
            }
        }
        if (seen !== n) throw new Error("source is not replayable (pass 2 had a different length)");

        let r = k - below;
        if (r < 0) continue; // bracket missed low: resample
        if (r < eqLo) return lo;
        r -= eqLo;
        if (r < mid.length) return selectInPlace(mid, r);
        r -= mid.length;
        if (r < eqHi) return hi;
        // bracket missed high: resample
    }
};

// In-place quickselect (Hoare partition, median-of-3). Mutates `a`.
const selectInPlace = (a, k) => {
    let lo = 0;
    let hi = a.length - 1;
    while (hi > lo) {
        const mid = (lo + hi) >>> 1;
        if (a[mid] < a[lo]) swap(a, mid, lo);
        if (a[hi] < a[lo]) swap(a, hi, lo);
        if (a[hi] < a[mid]) swap(a, hi, mid);
        const pivot = a[mid];
        let i = lo - 1;
        let j = hi + 1;
        for (;;) {
            do i++;
            while (a[i] < pivot);
            do j--;
            while (a[j] > pivot);
            if (i >= j) break;
            swap(a, i, j);
        }
        if (k <= j) hi = j;
        else lo = j + 1;
    }
    return a[lo];
};

const swap = (a, i, j) => {
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
};

// ---- sources -------------------------------------------------------------

// Seeded PRNG (mulberry32) so the "stream" of random numbers can be replayed.
// Math.random() can't be, which is why the demo doesn't use it.
const mulberry32 = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// n random numbers in [0, 1), delivered in reused Float64Array chunks.
const randomChunks = (seed, n, chunkSize = 1 << 16) =>
    function* () {
        const rand = mulberry32(seed);
        const chunk = new Float64Array(chunkSize);
        for (let done = 0; done < n; done += chunkSize) {
            const len = Math.min(chunkSize, n - done);
            for (let i = 0; i < len; i++) chunk[i] = rand();
            yield len === chunkSize ? chunk : chunk.subarray(0, len);
        }
    };

// A file of raw little-endian float64s, delivered in reused chunks.
const fileChunks = (path, chunkSize = 1 << 16) =>
    function* () {
        const fd = fs.openSync(path, "r");
        const chunk = new Float64Array(chunkSize);
        const bytes = new Uint8Array(chunk.buffer);
        try {
            for (;;) {
                let got = 0;
                while (got < bytes.length) {
                    const r = fs.readSync(fd, bytes, got, bytes.length - got, null);
                    if (r === 0) break;
                    got += r;
                }
                if (got === 0) return;
                yield chunk.subarray(0, got >>> 3);
                if (got < bytes.length) return;
            }
        } finally {
            fs.closeSync(fd);
        }
    };

module.exports = { streamSelect, selectInPlace, randomChunks, fileChunks, mulberry32 };

// ---- demo: median of 100M numbers without ever holding them all ----------
// Run directly: node streamSelect.js
// Swap in fileChunks("some/file.bin") to select from raw float64s on disk.
if (require.main === module) {
    (async () => {
        const n = 100000000;
        const start = Date.now();
        const median = await streamSelect(randomChunks(7, n), Math.floor(n / 2));
        console.log(median, Date.now() - start, "ms");
        console.log("peak memory", Math.round(process.memoryUsage().rss / 1048576), "MB");
    })();
}

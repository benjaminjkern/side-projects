const quickSelect = (array, k) => {
    if (array.length === 1 && k === 0) return array[0];
    const pivot = array[Math.floor(Math.random() * array.length)];
    const lessThanPivot = array.filter((x) => x < pivot);
    if (lessThanPivot.length > k) return quickSelect(lessThanPivot, k);
    const greaterThanPivot = array.filter((x) => x > pivot);
    if (greaterThanPivot.length < array.length - k) return pivot;
    return quickSelect(
        greaterThanPivot,
        k - (array.length - greaterThanPivot.length),
    );
};

const swap = (a, i, j) => {
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
};

// Same idea as quickSelect, but partitions in place on a single copy of the
// input instead of allocating two filtered arrays per level. Median-of-3
// pivot, Hoare partition, iterative. ~7x faster than quickSelect at n = 1e6.
const fastSelect = (input, k) => {
    const a = input.slice();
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
        while (true) {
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

// Floyd-Rivest: for big ranges, first select on a small sample around k to
// get a near-perfect pivot, then partition. ~10x faster than quickSelect.
const floydRivest = (input, k) => {
    const a = input.slice();
    floydRivestSelect(a, k, 0, a.length - 1);
    return a[k];
};

const floydRivestSelect = (a, k, left, right) => {
    while (right > left) {
        if (right - left > 600) {
            const n = right - left + 1;
            const i = k - left + 1;
            const z = Math.log(n);
            const s = 0.5 * Math.exp((2 * z) / 3);
            const sd =
                0.5 * Math.sqrt((z * s * (n - s)) / n) * (i < n / 2 ? -1 : 1);
            const newLeft = Math.max(left, Math.floor(k - (i * s) / n + sd));
            const newRight = Math.min(
                right,
                Math.floor(k + ((n - i) * s) / n + sd),
            );
            floydRivestSelect(a, k, newLeft, newRight);
        }
        const t = a[k];
        let i = left;
        let j = right;
        swap(a, left, k);
        if (a[right] > t) swap(a, right, left);
        while (i < j) {
            swap(a, i, j);
            i++;
            j--;
            while (a[i] < t) i++;
            while (a[j] > t) j--;
        }
        if (a[left] === t) swap(a, left, j);
        else {
            j++;
            swap(a, j, right);
        }
        if (j <= k) left = j + 1;
        if (k <= j) right = j - 1;
    }
};

const slowSelect = (array, k) => {
    array.sort();
    return array[k];
};

const array = Array(100000000)
    .fill()
    .map(() => Math.random());

const time = (func) => {
    const start = Date.now();
    func();
    console.log(Date.now() - start);
};
// time(() => quickSelect(array, Math.floor(array.length / 2)));
time(() => fastSelect(array, Math.floor(array.length / 2)));
// time(() => floydRivest(array, Math.floor(array.length / 2)));
// time(() => slowSelect(array, Math.floor(array.length / 2)));

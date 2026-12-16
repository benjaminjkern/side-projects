const fs = require('fs');
const path = require('path');

const getScoreRaw = () => {
    // Gaussian -inf to +inf mean=0 std=1 (Box-Muller)
    const u = 1 - Math.random(); // (0, 1] so log(u) is never -inf
    const v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

const montecarlo = (N, R, diff) => {
    let wins = 0;
    nexttimestep: for (let r = 0; r < R; r++) {
        const arr = Array(N).fill().map(getScoreRaw);
        for (let i = 1; i < N; i++) {
            if (arr[0] + diff < arr[i]) continue nexttimestep;
        }
        wins++;
    }
    return wins;
};

// Numerical Recipes erfcc, fractional error < 1.2e-7 everywhere
const erfc = (z) => {
    const x = Math.abs(z);
    const t = 1 / (1 + 0.5 * x);
    const poly = [-1.26551223, 1.00002368, 0.37409196, 0.09678418, -0.18628806, 0.27886807, -1.13520398, 1.48851587, -0.82215223, 0.17087277].reduceRight((acc, c) => c + t * acc, 0);
    const r = t * Math.exp(-x * x + poly);
    return z >= 0 ? r : 2 - r;
};
const normPdf = (x) => Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
const normCdf = (x) => 0.5 * erfc(-x / Math.SQRT2);

// P(win) = integral of pdf(x) * cdf(x + diff)^(N - 1) dx, Simpson's rule on [-10, 10]
const exact = (N, diff, steps = 400) => {
    const h = 20 / steps;
    let sum = 0;
    for (let k = 0; k <= steps; k++) {
        const x = -10 + k * h;
        const w = k === 0 || k === steps ? 1 : k % 2 ? 4 : 2;
        sum += w * normPdf(x) * normCdf(x + diff) ** (N - 1);
    }
    return (sum * h) / 3;
};

const Ns = [...new Set(Array.from({ length: 41 }, (_, i) => Math.round(2 * 5000 ** (i / 40))))]; // 2 to 10000, log spaced
const diffs = Array.from({ length: 91 }, (_, i) => (i - 30) / 10); // -3 to 6
// ratio = random weight / diff weight. ratio * random + diff wins exactly when random + diff / ratio does
const ratios = Array.from({ length: 21 }, (_, i) => +(10 ** ((i - 10) / 5)).toPrecision(2)); // 0.01 to 100, log spaced
const surfaces = ratios.map((ratio) => diffs.map((diff) => Ns.map((N) => +(100 * exact(N, diff / ratio)).toFixed(4))));

// Spot check the integral against simulation
const runs = 5000;
const mc = [2, 5, 10, 30, 100, 300, 1000].flatMap((N) =>
    [-2, -1, 0, 1, 2, 3, 4, 5].map((diff) => ({ N, diff, p: montecarlo(N, runs, diff) / runs }))
);
const worst = Math.max(
    ...mc.map(({ N, diff, p }) => {
        const q = exact(N, diff);
        return Math.abs(p - q) / Math.sqrt(Math.max(q * (1 - q), 1e-12) / runs);
    })
);
console.log(`Monte Carlo vs exact: worst deviation ${worst.toFixed(2)} std errors over ${mc.length} points`);

// The runs above used ratio 1, and a run at diff is the same run at (diff * ratio, ratio), so the dots slide along diff
const dots = ratios.map((ratio) =>
    mc.map(({ N, diff, p }) => ({ N, diff: diff * ratio, p })).filter(({ diff }) => diff >= diffs[0] && diff <= diffs[diffs.length - 1])
);

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Win Probability</title>
<script src="https://cdn.plot.ly/plotly-2.35.2.min.js"></script>
</head>
<body style="margin:0">
<div id="plot" style="width:100vw;height:100vh"></div>
<script>
const { Ns, diffs, ratios, surfaces, dots } = ${JSON.stringify({ Ns, diffs, ratios, surfaces, dots })};
const start = ratios.indexOf(1);
const dotCoords = (i) => ({ x: dots[i].map((d) => d.N), y: dots[i].map((d) => d.diff), z: dots[i].map((d) => 100 * d.p) });

Plotly.newPlot('plot', [
    {
        type: 'surface',
        name: 'exact',
        x: Ns,
        y: diffs,
        z: surfaces[start],
        cmin: 0,
        cmax: 100,
        colorscale: 'Viridis',
        colorbar: { title: { text: 'win %' } },
        hovertemplate: 'N=%{x}<br>diff=%{y}<br>win=%{z:.3f}%<extra></extra>',
    },
    {
        type: 'scatter3d',
        mode: 'markers',
        name: 'Monte Carlo (${runs} runs)',
        ...dotCoords(start),
        marker: { size: 3, color: 'red' },
        hovertemplate: 'N=%{x}<br>diff=%{y:.3g}<br>win=%{z:.2f}%<extra>Monte Carlo</extra>',
    },
], {
    title: { text: 'Player 0 scores ratio · N(0, 1) + diff, the other N - 1 score ratio · N(0, 1)' },
    showlegend: true,
    legend: { x: 0, y: 1 },
    margin: { b: 120 },
    scene: {
        xaxis: { title: { text: 'N (players)' }, type: 'log' },
        yaxis: { title: { text: 'diff (bonus to player 0)' }, range: [diffs[0], diffs[diffs.length - 1]] },
        zaxis: { title: { text: 'win %' }, range: [0, 100] },
    },
    sliders: [{
        active: start,
        currentvalue: { prefix: 'ratio (random weight / diff weight) = ' },
        steps: ratios.map((ratio, i) => {
            const { x, y, z } = dotCoords(i);
            return { label: String(ratio), method: 'restyle', args: [{ x: [Ns, x], y: [diffs, y], z: [surfaces[i], z] }] };
        }),
    }],
});
</script>
</body>
</html>
`;

const out = path.join(__dirname, 'win.html');
fs.writeFileSync(out, html);
console.log(`Wrote ${out}`);

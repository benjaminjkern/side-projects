let canvas, ctx;

const restart = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    originPos = [0, canvas.height / 2];
    originScale = [canvas.height / 2 / 10, canvas.height / 2 / 10];

    draw({ method: eulerForward, DT: 1, color: "black" });
    draw({ method: eulerForward, DT: 0.1, color: "red" });
    draw({ method: eulerForward, DT: 0.01, color: "green" });
};

window.onload = () => {
    canvas = document.getElementById("canvas");
    ctx = canvas.getContext("2d");
    restart();
};

window.onresize = restart;

const startState = { pos: [0, 1], t: 0 };

const f = ({ pos: [x, y] }) => [1, 0.1 * y];

const C = 0.1;

const eulerForward = (state, DT) => {
    state.pos[0] += DT;
    state.pos[1] += DT * C * state.pos[1];
};

const draw = ({ method, DT, color }) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    const state = {
        ...startState,
        pos: [...startState.pos],
    };
    ctx.moveTo(...toScreenCoords(state.pos));
    for (let i = 0; i < 100; i++) {
        method(state, DT);
        ctx.arc(...toScreenCoords(state.pos), 5, 0, 2 * Math.PI);
        ctx.lineTo(...toScreenCoords(state.pos));
    }
    ctx.stroke();
};

const toScreenCoords = ([x, y]) => {
    return [
        x * originScale[0] + originPos[0],
        -y * originScale[1] + originPos[1],
    ];
};

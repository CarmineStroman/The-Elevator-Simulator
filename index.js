const canvas = document.getElementById("canvas");
const width = (canvas.width = window.innerWidth);
const height = (canvas.height = window.innerHeight);
const ctx = canvas.getContext("2d");
let shapes = []

class Rectangle {
    constructor(color, getBounds) {
        this.color = color;
        this.getBounds = getBounds;
        this.resize();
    }

    resize() {
        const bounds = this.getBounds();
        this.xpos = bounds.xpos;
        this.ypos = bounds.ypos;
        this.width = bounds.width;
        this.height = bounds.height;
    }

    draw(context) {
        context.fillStyle = this.color
        context.fillRect(this.xpos, this.ypos, this.width, this.height);
    }
};

class Text {
    constructor(text, weight=0, size, fonts, color, getLayout/*xpos, ypos*/) {
        this.text = text;
        this.weight = weight;
        this.fonts = fonts;
        this.color = color;
        this.getLayout = getLayout;
        this.resize();
    }

    resize() {
        const layout = this.getLayout();
        this.size = layout.size;
        this.xpos = layout.xpos;
        this.ypos = layout.ypos;
    }

    draw(context) {
        const fontString = `${this.weight ? this.weight + " " : ""}${this.size}px ${this.fonts.join(", ")}`;
    
        // Ensure fonts load properly before drawing
        document.fonts.load(fontString).then(() => {
            context.font = fontString;
            context.fillStyle = this.color;
            context.fillText(this.text, this.xpos, this.ypos)
        })
    }
};

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const shape of shapes) {
        shape.resize();
        shape.draw(ctx);
    }
}

function init() {
    // Create title
    const titleLine1 = new Text("THE\n", 600, Math.round(canvas.height/32), ['Chakra Petch', "sans-serif"], "white", () => ({
        size: Math.round(canvas.height / 32),
        xpos: canvas.width / 16,
        ypos: canvas.height / 9,
    }));
    const titleLine2 = new Text("ELEVATOR SIMULATOR", 600, Math.round(canvas.height/12), ['Chakra Petch', "sans-serif"], "white", () => ({
        size: Math.round(canvas.height / 12),
        xpos: canvas.width / 16,
        ypos: canvas.height / 5
    }));

    // Create background
    canvas.style.background = "black";
    const ground = new Rectangle("green", () => ({
        xpos: 0,
        ypos: canvas.height - canvas.height / 16,
        width: canvas.width,
        height: canvas.height / 16
    }));
    const buildingFrame = new Rectangle("#7B4D3A", () => ({
        xpos: canvas.width / 2 - (canvas.width / 6) / 2,
        ypos: ground.ypos - canvas.height / 1.5,
        width: canvas.width / 6,
        height: canvas.height / 1.5
    }));

    shapes.push(titleLine1, titleLine2, ground, buildingFrame);

    window.addEventListener("resize", resizeCanvas);
    resizeCanvas()
}

init()

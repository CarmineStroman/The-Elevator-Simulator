const canvas = document.getElementById("canvas");
const width = (canvas.width = window.innerWidth);
const height = (canvas.height = window.innerHeight);
const ctx = canvas.getContext("2d");
const shapes = [];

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
        context.fillStyle = this.color;
        context.fillRect(this.xpos, this.ypos, this.width, this.height);
    }
}

class Text {
    constructor(text, weight=0, size, fonts, color, getLayout) {
        this.text = text;
        this.weight = weight;
        this.size = size;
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
            context.fillText(this.text, this.xpos, this.ypos);
        });
    }
}

class Door {
    constructor(doorFrame, handles, windows) {
        this.doorFrame = doorFrame;
        this.handles = handles;
        this.windows = windows;
    }

    resize() {
        this.doorFrame.resize();
        for (const handle of this.handles) {
            handle.resize();
        }
        for (const win of this.windows) {
            win.resize();
        }
    }

    draw(context) {
        this.doorFrame.draw(context);
        for (const window of this.windows) {
            window.draw(context);
        }
        for (const handle of this.handles) {
            handle.draw(context);
        }
    }
}

class Background {
    ground = null;
    layer = 0;

    build() {
        // Create background
        canvas.style.background = "black";
        this.ground = new Rectangle("green", () => ({
            xpos: 0,
            ypos: canvas.height - canvas.height / 16,
            width: canvas.width,
            height: canvas.height / 16
        }));
    }

    resize() {
        this.ground.resize();
    }

    draw(context) {
        this.ground.draw(context);
    }
}

class Building {
    buildingFrame = null;
    door = null;
    roomWindows = [];
    elevatorWindows = [];
    elevator = null;
    floors = 6;
    layer = 1;

    build(ground) {
        this.buildingFrame = new Rectangle("#7B4D3A", () => ({
            xpos: canvas.width / 2 - (canvas.width / 6) / 2,
            ypos: ground.ypos - canvas.height / 1.5,
            width: canvas.width / 6,
            height: canvas.height / 1.5
        }));

        // Create door parts
        const frame = this.buildingFrame;
        const handles = [];
        const windows = [];
        const doorFrame = new Rectangle("#708090", () => ({
            xpos: frame.xpos * 1.13 - 0.05,
            ypos: ground.ypos - canvas.height / 10,
            width: frame.width * 0.38,
            height: frame.height * 0.15
        }));
        const handle1 = new Rectangle("black", () => ({
            xpos: doorFrame.xpos * 1.050,
            ypos: ground.ypos - canvas.height / 20,
            width: doorFrame.width * 0.05,
            height: doorFrame.height * 0.3
        }));
        const handle2 = new Rectangle("black", () => ({
            xpos: doorFrame.xpos * 1.075,
            ypos: ground.ypos - canvas.height / 20,
            width: doorFrame.width * 0.05,
            height: doorFrame.height * 0.3
        }));
        const window1 = new Rectangle("yellow", () => ({
            xpos: doorFrame.xpos * 1.075,
            ypos: ground.ypos - canvas.height / 12,
            width: doorFrame.width * 0.33,
            height: doorFrame.height * 0.25
        }));
        const window2 = new Rectangle("yellow", () => ({
            xpos: doorFrame.xpos * 1.014,
            ypos: ground.ypos - canvas.height / 12,
            width: doorFrame.width * 0.33,
            height: doorFrame.height * 0.25
        }));

        // Build door instance
        handles.push(handle1, handle2);
        windows.push(window1, window2);
        this.door = new Door(doorFrame, handles, windows);
    }

    resize() {
        this.buildingFrame.resize();
        this.door.resize();
    }

    draw(context) {
        this.buildingFrame.draw(context);
        this.door.draw(context);
    }
}

class Menu {
    titleLine1 = null;
    titleLine2 = null;

    build() {
        // Create title
        this.titleLine1 = new Text("THE\n", 600, Math.round(canvas.height/32), ['Chakra Petch', "sans-serif"], "white", () => ({
            size: Math.round(canvas.height / 32),
            xpos: canvas.width / 16,
            ypos: canvas.height / 9,
        }));
        this.titleLine2 = new Text("ELEVATOR SIMULATOR", 600, Math.round(canvas.height/12), ['Chakra Petch', "sans-serif"], "white", () => ({
            size: Math.round(canvas.height / 12),
            xpos: canvas.width / 16,
            ypos: canvas.height / 5
        }));
    }

    resize() {
        this.titleLine1.resize();
        this.titleLine2.resize();
    }

    draw(context) {
        this.titleLine1.draw(context);
        this.titleLine2.draw(context);
    }
}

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
    // Create background
    const background = new Background();
    background.build();

    // Create building
    const building = new Building();
    building.build(background.ground);

    // Create start menu
    const startMenu = new Menu();
    startMenu.build();

    shapes.push(background, building, startMenu);

    window.addEventListener("resize", resizeCanvas);
    resizeCanvas()
}

init();

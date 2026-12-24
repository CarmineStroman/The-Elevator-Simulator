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

class Elevator {
    constructor(elevatorWindows) {
        this.elevatorWindows = elevatorWindows;
        this.currentFloor = 0;
        // Indicate door closed with 0 and open with 1
        this.doorOpenProgress = 0;

        this.leftDoor = new Rectangle("#B8C0C8", () => {
            const window = this.elevatorWindows[this.currentFloor];
            const doorWidth = (window.width / 2) * (1 - this.doorOpenProgress);
            return {
                xpos: window.xpos,
                ypos: window.ypos,
                width: doorWidth,
                height: window.height
            };
        });
        this.rightDoor = new Rectangle("#B8C0C8", () => {
            const window = this.elevatorWindows[this.currentFloor];
            const doorWidth = (window.width / 2) * (1 - this.doorOpenProgress);
            return {
                xpos: window.xpos + window.width - doorWidth,
                ypos: window.ypos,
                width: doorWidth,
                height: window.height
            };
        });
        this.opening = new Rectangle("#4A5058", () => {
            const window = this.elevatorWindows[this.currentFloor];
            const openWidth = window.width * this.doorOpenProgress;
            return {
                xpos: window.xpos + (window.width - openWidth) / 2,
                ypos: window.ypos,
                width: openWidth,
                height: window.height
            };
        });
    }

    resize() {
        this.leftDoor.resize();
        this.rightDoor.resize();
        this.opening.resize();
    }

    draw(context) {
        this.leftDoor.draw(context);
        this.rightDoor.draw(context);
        this.opening.draw(context);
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
    floorHeights = [];
    floors = 6;
    layer = 2;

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

        // Build floor windows
        this.getFloorHeights(this.floors);
        const windowsPerFloor = 4;
        const totalWindows = this.floors * windowsPerFloor;

        for (let i = 0; i < totalWindows; i++) {
            // Ensure each floor has 3 room windows and 1 elevator window
            const floor = Math.floor(i / windowsPerFloor) + 1;

            // Delegate columns 0-2 for room windows, and column 3 for elevator windows
            const col = i % windowsPerFloor;
            const isElevator = col === 3;
            const color = isElevator ? "#B8C0C8" : "yellow";

            const window = new Rectangle(color, () => {
                // Calculate the floor's allocated pixel height and window padding
                const floorBandHeight = this.floorHeights[floor - 1] - this.floorHeights[floor];
                const gapX = frame.width * 0.05;
                const gapY = floorBandHeight * 0.2;

                // Set small square windows for rooms to allocate for longer elevator window
                const usableWidth = frame.width - gapX * (windowsPerFloor + 1);
                const maxWinHeight = floorBandHeight - gapY * 2;
                const roomSize = Math.min(maxWinHeight, (usableWidth / windowsPerFloor) * 0.85);
                const elevatorWidth = usableWidth - roomSize * 3;

                if (isElevator) {
                    return {
                        xpos: frame.xpos + gapX + 3 * (roomSize + gapX),
                        ypos: this.floorHeights[floor] + gapY,
                        width: elevatorWidth,
                        height: maxWinHeight
                    };
                }
                return {
                    xpos: frame.xpos + gapX + col * (roomSize + gapX),
                    ypos: this.floorHeights[floor] + (floorBandHeight - roomSize) / 2,
                    width: roomSize,
                    height: roomSize
                };
            });

            if (isElevator) {
                this.elevatorWindows.push(window);
            } else {
                this.roomWindows.push(window)
            }
        }

        // Build elevator
        this.elevator = new Elevator(this.elevatorWindows);
    }

    getFloorHeights(floorCount) {
        this.floorHeights = [];

        // Calculate the height of the building lobby
        const lobbyTop = this.door.doorFrame.ypos;
        const upperHeight = lobbyTop - this.buildingFrame.ypos;
        this.floorHeights.push(lobbyTop);

        // Calculate the height of the upper floors
        const floorHeight = upperHeight / floorCount;
        for (let i = 1; i <= floorCount; i++) {
            this.floorHeights.push(lobbyTop - floorHeight * i);
        }
    }

    resize() {
        this.buildingFrame.resize();
        this.door.resize();
        this.getFloorHeights(this.floors);

        for (const window of this.roomWindows) {
            window.resize();
        }
        for (const window of this.elevatorWindows) {
            window.resize();
        }
        this.elevator.resize();
    }

    draw(context) {
        this.buildingFrame.draw(context);
        this.door.draw(context);

        for (const window of this.roomWindows) {
            window.draw(context);
        }
        for (const window of this.elevatorWindows) {
            window.draw(context);
        }
        this.elevator.draw(context);
    }
}

class Menu {
    titleLine1 = null;
    titleLine2 = null;
    layer = 3;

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

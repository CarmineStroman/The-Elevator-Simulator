const canvas = document.getElementById("canvas");
const startBtn = document.getElementById("start-btn");
const settingsBtn = document.getElementById("settings-btn");
const settingsOverlay = document.getElementById("settings-overlay");
const saveBtn = document.getElementById("save-btn");
const algorithmSelect = document.getElementById("algorithm-select");
const width = (canvas.width = window.innerWidth);
const height = (canvas.height = window.innerHeight);
const ctx = canvas.getContext("2d");
const shapes = [];
const floorControls = [];
const timelineTicks = [];
const ElevatorState = Object.freeze({
    IDLE: "idle",
    MOVING: "moving",
    OPENING: "opening",
    HOLDING: "holding",
    CLOSING: "closing"
});
let lastQueueKey = null;
let pendingRequest = null;

class Camera {
    x = 0;
    y = 0;
    zoom = 1;
    isZooming = false;
    inSimView = false;
    zoomProgress = 0;
    startCam = null;
    endCam = null;
    resolveZoom = null;

    /**
     * Starts a smooth camera transition from its current position and scale to a target state.
     * The animation is driven each frame by {@link Camera.update}.
     *
     * @param {{ x: number, y: number, zoom: number }} endCam - Target camera state.
     * @returns {Promise<void>} Resolves once the zoom animation reaches completion.
     */
    startZoom(endCam) {
        this.startCam = { x: this.x, y: this.y, zoom: this.zoom };
        this.endCam = endCam;
        this.zoomProgress = 0;
        this.isZooming = true;

        return new Promise((resolve) => {
            this.resolveZoom = resolve;
        });
    }

    /**
     * Linearly interpolates between two values.
     *
     * @param {number} start - The starting value (returned when t = 0).
     * @param {number} end - The target value (returned when t = 1).
     * @param {number} t - The normalized progress (typically 0 to 1).
     * @returns {number} The interpolated value between start and end at progress t.
     */
    lerp(start, end, t) {
        return start + (end - start) * t;
    }

    /**
     * Advances the active camera zoom transition by one frame.
     * Does nothing when no zoom is in progress, and resolves the promise
     * from {@link Camera.startZoom} once complete.
     */
    update() {
        if (!this.isZooming)
            return;

        this.zoomProgress = Math.min(this.zoomProgress + 0.005, 1);
        const t = 1 - Math.pow(1 - this.zoomProgress, 3.5);

        this.x = this.lerp(this.startCam.x, this.endCam.x, t);
        this.y = this.lerp(this.startCam.y, this.endCam.y, t);
        this.zoom = this.lerp(this.startCam.zoom, this.endCam.zoom, t);

        if (this.zoomProgress === 1) {
            this.isZooming = false;
            if (this.resolveZoom) {
                const resolve = this.resolveZoom;
                this.resolveZoom = null;
                resolve();
            }
        }
    }
}

class Rectangle {
    constructor(color, getBounds) {
        this.color = color;
        this.getBounds = getBounds;
        this.resize();
    }

    /**
     * Recomputes this rectangle's position and size from its bounds callback.
     */
    resize() {
        const bounds = this.getBounds();
        this.xpos = bounds.xpos;
        this.ypos = bounds.ypos;
        this.width = bounds.width;
        this.height = bounds.height;
    }

    /**
     * Draws this rectangle onto the given 2D canvas context.
     *
     * @param {CanvasRenderingContext2D} context - The canvas rendering context to draw on.
     */
    draw(context) {
        context.fillStyle = this.color;
        context.fillRect(this.xpos, this.ypos, this.width, this.height);
    }
}

class Elevator {
    constructor(elevatorWindows) {
        // Indicate door closed with 0 and open with 1
        this.doorOpenProgress = 0;

        this.queue = [];
        this.elevatorWindows = elevatorWindows;
        this.currentFloor = 0;
        this.state = ElevatorState.IDLE;
        this.targetFloor = null;
        this.doorSpeed = 1.2;
        this.holdDuration = 1.5;
        this.holdTimer = 0;
        this.targetDirection = null;
        this.pendingDestination = null;
        this.activeRequest = null;
        this.algorithm = "fifo";

        // Continuous floor position (e.g. 2.4 = between floors 3 and 4)
        this.position = 0;
        // Floors per second
        this.moveSpeed = 0.5;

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

    /**
     * Advances the elevator state machine by one simulation step.
     *
     * Pulls queued requests when idle, moves toward the target floor, and cycles
     * the doors through opening, holding, and closing.
     *
     * @param {number} deltaTime - Elapsed time since the previous frame, in seconds.
     */
    update(deltaTime) {
        switch (this.state) {
            case ElevatorState.IDLE:
                if (this.queue.length === 0)
                    return;

                const nextRequest = this.getNextRequest();
                if (!nextRequest)
                    return;

                this.activeRequest = nextRequest;
                this.targetFloor = nextRequest.floor;
                this.targetDirection = nextRequest.direction;
                this.pendingDestination = nextRequest.destination;

                if (this.targetFloor === this.currentFloor)
                    this.state = ElevatorState.OPENING;
                else
                    this.state = ElevatorState.MOVING;
                return;
            case ElevatorState.MOVING:
                const distance = this.targetFloor - this.position;
                const step = this.moveSpeed * deltaTime;

                // Check if the elevator overshoots the distance
                if (Math.abs(distance) <= step) {
                    this.position = this.targetFloor;
                    this.currentFloor = this.targetFloor;
                    this.state = ElevatorState.OPENING;
                } else {
                    // Step elevator either forward or backward toward the target
                    this.position += Math.sign(distance) * step;
                }
                return;
            case ElevatorState.OPENING:
                this.doorOpenProgress += this.doorSpeed * deltaTime;
                if (this.doorOpenProgress >= 1) {
                    this.holdTimer = 0;
                    this.state = ElevatorState.HOLDING;
                    this.doorOpenProgress = 1;
                }
                return;
            case ElevatorState.HOLDING:
                this.holdTimer += deltaTime;
                if (this.holdTimer >= this.holdDuration)
                    this.state = ElevatorState.CLOSING;
                return;
            case ElevatorState.CLOSING:
                this.doorOpenProgress -= this.doorSpeed * deltaTime;
                if (this.doorOpenProgress <= 0) {
                    this.doorOpenProgress = 0;

                    if (this.pendingDestination !== null && this.pendingDestination !== this.currentFloor) {
                        this.targetDirection = this.pendingDestination > this.currentFloor ? "up" : "down";
                        this.targetFloor = this.pendingDestination;
                        this.pendingDestination = null;
                        this.state = ElevatorState.MOVING;
                    } else {
                        this.state = ElevatorState.IDLE;
                        this.activeRequest = null;
                        this.targetFloor = null;
                        this.targetDirection = null;
                        this.pendingDestination = null;
                    }
                }
                return;
        }
    }

    /**
     * Adds a new pickup request to the elevator queue.
     *
     * @param {number} floor - Zero-based floor index where the request was made.
     * @param {"up" | "down"} direction - Requested travel direction.
     * @param {number | null} [destination=null] - Optional zero-based destination floor index.
     * @returns {{ floor: number, direction: "up" | "down", destination: number | null }} The queued request object.
     */
    addRequest(floor, direction, destination=null) {
        const request = { floor, direction, destination };
        this.queue.push(request);
        return request;
    }

    /**
     * Removes and returns the next request from the queue based on the active algorithm.
     *
     * @returns {{ floor: number, direction: "up" | "down", destination: number | null } | null} The next request, or null if the queue is empty.
     */
    getNextRequest() {
        if (this.queue.length === 0)
            return null;

        switch (this.algorithm) {
            case "fifo":
            case "scan":
                // TODO: Implement SCAN selection here and return the chosen request
            default:
                return this.queue.shift();
        }
    }

    /**
     * Assigns a destination floor to an existing pickup request.
     *
     * Updates the active trip if the request is in progress, attaches it if the
     * request is still queued, or queues a new trip if the request has already completed.
     *
     * @param {{ floor: number, direction: "up" | "down", destination: number | null }} request - The pickup request to update.
     * @param {number} destination - Zero-based destination floor index.
     */
    setDestination(request, destination) {
        if (this.activeRequest === request && this.state !== ElevatorState.IDLE) {
            this.pendingDestination = destination;
            return;
        }

        // Check if elevator is still waiting for the queue
        if (this.queue.includes(request)) {
            request.destination = destination;
            return;
        }

        // Begin new trip
        let direction;
        if (destination > this.currentFloor) {
            direction = "up";
        } else if (destination < this.currentFloor) {
            direction = "down";
        } else {
            direction = request.direction;
        }
        this.addRequest(destination, direction, null);
    }

    /**
     * Recomputes the elevator door opening bounds after a layout change.
     */
    resize() {
        this.opening.resize();
    }

    /**
     * Draws the elevator door opening onto the given 2D canvas context.
     *
     * @param {CanvasRenderingContext2D} context - The canvas rendering context to draw on.
     */
    draw(context) {
        this.opening.draw(context);
    }
}

class Door {
    constructor(doorFrame, handles, windows) {
        this.doorFrame = doorFrame;
        this.handles = handles;
        this.windows = windows;
    }

    /**
     * Recomputes the bounds of the door frame, windows, and handles.
     */
    resize() {
        this.doorFrame.resize();
        for (const handle of this.handles) {
            handle.resize();
        }
        for (const window of this.windows) {
            window.resize();
        }
    }

    /**
     * Draws the door frame, windows, and handles in back-to-front order.
     *
     * @param {CanvasRenderingContext2D} context - The canvas rendering context to draw on.
     */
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

    /**
     * Sets the canvas background color and creates the ground rectangle.
     */
    build() {
        // Create background
        canvas.style.background = "black";
        this.ground = new Rectangle("green", () => ({
            xpos: 0,
            ypos: canvas.height - canvas.height / 16,
            width: canvas.width + canvas.width / 2,
            height: canvas.height / 16
        }));
    }

    /**
     * Recomputes the ground rectangle's bounds after a layout change.
     */
    resize() {
        this.ground.resize();
    }

    /**
     * Draws the ground rectangle onto the given 2D canvas context.
     *
     * @param {CanvasRenderingContext2D} context - The canvas rendering context to draw on.
     */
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

    /**
     * Constructs the building frame, lobby door, floor windows, and elevator.
     *
     * @param {Rectangle} ground - Ground rectangle used to anchor the building's base.
     */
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
                this.roomWindows.push(window);
            }
        }

        // Build elevator
        this.elevator = new Elevator(this.elevatorWindows);
    }

    /**
     * Computes and stores the world y-coordinate for each floor boundary.
     *
     * Index 0 is the top of the lobby door frame, and each subsequent index steps
     * upward to the top of the building frame in equal increments.
     *
     * @param {number} floorCount - Number of upper floors above the lobby.
     */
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

    /**
     * Recomputes the floor boundaries and bounds of all building components in dependency order.
     */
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

    /**
     * Draws the building frame, lobby door, windows, door seams, and elevator in back-to-front order.
     *
     * @param {CanvasRenderingContext2D} context - The canvas rendering context to draw on.
     */
    draw(context) {
        this.buildingFrame.draw(context);
        this.door.draw(context);

        for (const window of this.roomWindows) {
            window.draw(context);
        }
        for (const window of this.elevatorWindows) {
            window.draw(context);

            // Draw center door seam
            const seamWidth = window.width * 0.01;
            context.fillStyle = "black";
            context.fillRect(window.xpos + (window.width - seamWidth) / 2, window.ypos, seamWidth, window.height);
        }
        this.elevator.draw(context);
    }
}

const camera = new Camera();
const background = new Background();
const building = new Building();

/**
 * Resizes the canvas to match the viewport and updates the scene layout and camera.
 *
 * Updates the zoom target if a transition is in progress, snaps the camera and
 * repositions simulation overlays if already in sim view, then redraws the frame.
 */
function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    for (const shape of shapes) {
        shape.resize();
    }

    if (camera.isZooming) {
        camera.endCam = getSimCamera(building, background);
    } else if (camera.inSimView) {
        const target = getSimCamera(building, background);
        camera.x = target.x;
        camera.y = target.y;
        camera.zoom = target.zoom;
        positionFloorButtons(building, camera);
        positionTimeline(building, camera);
    }

    drawFrame(camera);
}

/**
 * Clears the canvas and draws all scene shapes transformed by the given camera.
 *
 * @param {Camera} camera - Camera defining the view offset and zoom level.
 */
function drawFrame(camera) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    for (const shape of shapes) {
        shape.draw(ctx);
    }

    ctx.restore();
}

/**
 * Computes the camera state for simulation view, framing the building vertically
 * from slightly above the roof to the ground with the elevator shaft anchored near the left edge.
 *
 * @param {Building} building - Building instance providing the frame and elevator window bounds.
 * @param {Background} background - Background instance providing the ground boundary.
 * @returns {{ x: number, y: number, zoom: number }} Target camera state for simulation view.
 */
function getSimCamera(building, background) {
    const frame = building.buildingFrame;
    const ground = background.ground;
    const elevator = building.elevatorWindows[0];

    const topWorldY = frame.ypos - frame.height * 0.02;
    const bottomWorldY = ground.ypos;
    const leftWorldX = elevator.xpos - elevator.width * 0.6;

    const viewHeight = bottomWorldY - topWorldY;
    const targetZoom = canvas.height / viewHeight;

    return {
        x: -leftWorldX * targetZoom,
        y: -topWorldY * targetZoom,
        zoom: targetZoom
    };
}

/**
 * Converts world-space coordinates to screen-space pixel coordinates.
 *
 * @param {number} worldX - X coordinate in world space.
 * @param {number} worldY - Y coordinate in world space.
 * @param {Camera} camera - Camera defining the current offset and zoom level.
 * @returns {{ x: number, y: number }} Corresponding coordinates in screen space.
 */
function worldToScreen(worldX, worldY, camera) {
    return {
        x: worldX * camera.zoom + camera.x,
        y: worldY * camera.zoom + camera.y
    };
}

/**
 * Closes all floor direction popups.
 */
function closeAllPopups() {
    for (const control of floorControls) {
        control.querySelector(".direction-popup").classList.remove("open");
    }
}

/**
 * Opens the elevator control panel and updates its floor badge.
 *
 * @param {number} floor - Zero-based floor index used to display the 1-based floor label.
 */
function openElevatorPanel(floor) {
    const panel = document.getElementById("elevator-panel");
    const badge = document.getElementById("panel-floor-badge");
    badge.textContent = `FLOOR ${floor + 1}`;
    panel.classList.add("visible");
    panel.setAttribute("aria-hidden", "false");
}

/**
 * Closes the elevator control panel and clears the pending request reference.
 */
function closeElevatorPanel() {
    const panel = document.getElementById("elevator-panel");
    panel.classList.remove("visible");
    panel.setAttribute("aria-hidden", "true");
    pendingRequest = null;
}

/**
 * Syncs the algorithm selector with the elevator's current algorithm, blurs the canvas, and opens the settings overlay.
 */
function openSettings() {
    algorithmSelect.value = building.elevator.algorithm;
    canvas.classList.add("is-blurred");
    settingsOverlay.classList.add("visible");
    settingsOverlay.setAttribute("aria-hidden", "false");
}

/**
 * Removes the canvas blur and closes the settings overlay.
 */
function closeSettings() {
    canvas.classList.remove("is-blurred");
    settingsOverlay.classList.remove("visible");
    settingsOverlay.setAttribute("aria-hidden", "true");
}

/**
 * Creates a direction call button for a specific floor.
 *
 * @param {number} floor - Zero-based floor index the button calls the elevator to.
 * @param {"up" | "down"} direction - Direction associated with the call request.
 * @returns {HTMLButtonElement} Configured button element for the direction popup.
 */
function createDirectionButton(floor, direction) {
    const isUp = direction === "up";
    const btn = document.createElement("button");
    btn.className = "direction-btn";
    btn.textContent = isUp ? "▲" : "▼";
    btn.dataset.floor = floor;
    btn.dataset.direction = direction;
    btn.setAttribute("aria-label", `Call elevator ${direction} from floor ${floor + 1}`);
    return btn;
}

/**
 * Builds the floor call buttons and direction popups for each floor and wires up their click listeners.
 *
 * Replaces any existing controls in the container and resets {@link floorControls}. Clicking a direction
 * button queues a pickup request, updates {@link pendingRequest}, and opens the elevator panel.
 *
 * @param {Building} building - Building instance providing the floor count and elevator request queue.
 */
function createFloorButtons(building) {
    const container = document.getElementById("floor-buttons");
    container.innerHTML = "";
    floorControls.length = 0;

    const lastFloor = building.elevatorWindows.length - 1;

    building.elevatorWindows.forEach((_, floor) => {
        const control = document.createElement("div");
        control.className = "floor-control";

        const floorBtn = document.createElement("button");
        floorBtn.className = "floor-btn";
        floorBtn.textContent = floor + 1;
        floorBtn.dataset.floor = floor;

        const popup = document.createElement("div");
        popup.className = "direction-popup";

        if (floor < lastFloor)
            popup.appendChild(createDirectionButton(floor, "up"));
        if (floor > 0)
            popup.appendChild(createDirectionButton(floor, "down"));
        control.append(floorBtn, popup);
        container.appendChild(control);
        floorControls.push(control);
    });

    // Single delegated listener for all floor and direction buttons
    container.addEventListener("click", (event) => {
        const directionBtn = event.target.closest(".direction-btn");
        if (directionBtn) {
            const floor = Number(directionBtn.dataset.floor);
            const direction = directionBtn.dataset.direction;
            pendingRequest = building.elevator.addRequest(floor, direction);
            closeAllPopups();
            openElevatorPanel(floor);
            return;
        }

        const floorBtn = event.target.closest(".floor-btn");
        if (floorBtn) {
            const popup = floorBtn.closest(".floor-control").querySelector(".direction-popup");
            const isOpen = popup.classList.contains("open");
            closeAllPopups();
            if (!isOpen)
                popup.classList.add("open");
        }
    });

    // Close popup when clicking outside of floor button
    document.addEventListener("click", (event) => {
        if (!event.target.closest(".floor-control"))
            closeAllPopups();
    });
}

/**
 * Positions each floor's call button control beside its elevator window in screen space.
 *
 * Updates the matching {@link floorControls} element's position based on the current camera view.
 *
 * @param {Building} building - Building instance providing elevator window positions.
 * @param {Camera} camera - Active camera used to convert world coordinates to screen pixels.
 */
function positionFloorButtons(building, camera) {
    building.elevatorWindows.forEach((window, floor) => {
        const control = floorControls[floor];
        const worldX = window.xpos + window.width + window.width * 0.35;
        const worldY = window.ypos + window.height / 2;
        const screen = worldToScreen(worldX, worldY, camera);

        control.style.left = `${screen.x}px`;
        control.style.top = `${screen.y}px`;
    });
}

/**
 * Creates floor tick markers along the timeline track, ordered from bottom floor to top.
 *
 * Resets and repopulates {@link timelineTicks} to match the building's floors.
 *
 * @param {Building} building - Building instance providing the floor count.
 */
function createTimeline(building) {
    const track = document.getElementById("timeline-track");
    const maxFloor = building.elevatorWindows.length - 1;
    timelineTicks.length = 0;

    building.elevatorWindows.forEach((_, floor) => {
        const tick = document.createElement("div");
        tick.className = "timeline-tick";
        tick.dataset.floor = floor;

        // Format top floor at top (0%) and bottom floor at the bottom (100%)
        tick.style.top = `${(1 - floor / maxFloor) * 100}%`;

        const line = document.createElement("span");
        line.className = "timeline-tick-line";

        const label = document.createElement("span");
        label.textContent = floor + 1;

        tick.append(line, label);
        track.appendChild(tick);
        timelineTicks.push(tick);
    });
}

/**
 * Aligns the timeline track vertically to span from the top floor window to the bottom floor window.
 *
 * @param {Building} building - Building instance providing elevator window positions.
 * @param {Camera} camera - Active camera used to convert world coordinates to screen pixels.
 */
function positionTimeline(building, camera) {
    const windows = building.elevatorWindows;
    const firstWindow = windows[0];
    const lastWindow = windows[windows.length - 1];

    // Offset timeline right enough to clear the floor buttons
    const bottomScreen = worldToScreen(0, firstWindow.ypos + firstWindow.height / 2, camera);
    const topScreen = worldToScreen(0, lastWindow.ypos + lastWindow.height / 2, camera);

    const track = document.getElementById("timeline-track");
    track.style.top = `${topScreen.y}px`;
    track.style.height = `${bottomScreen.y - topScreen.y}px`;
}

/**
 * Syncs the timeline marker position and updates target and queued highlights on the floor ticks.
 *
 * Moves the marker based on the elevator's current position and toggles state classes on
 * {@link timelineTicks} for the active target and queued floors.
 *
 * @param {Elevator} elevator - Elevator instance providing position, target floor, and request queue.
 */
function updateTimeline(elevator) {
    const marker = document.getElementById("timeline-marker");
    const maxFloor = elevator.elevatorWindows.length - 1;

    const percentFromTop = (1 - elevator.position / maxFloor) * 100;
    marker.style.top = `${percentFromTop}%`;

    const queuedFloors = new Set(elevator.queue.map((req) => req.floor));
    timelineTicks.forEach((tick, floor) => {
        tick.classList.toggle("is-target", floor === elevator.targetFloor);
        tick.classList.toggle("is-queued", queuedFloors.has(floor));
    });
}

/**
 * Re-renders the current target and queued request displays when the elevator's state or visible cap changes.
 *
 * Skips DOM updates when the serialized state matches {@link lastQueueKey}, otherwise updates it and
 * limits the queue list display based on viewport width.
 *
 * @param {Elevator} elevator - Elevator instance providing the active target and request queue.
 */
function updateQueueDisplay(elevator) {
    // Adjust number of displayed requests queued based on window size
    const maxVisible = window.innerWidth < 1050 ? 3 : 10;

    const currentKey = elevator.targetFloor === null
        ? "idle"
        : `${elevator.targetFloor}:${elevator.targetDirection}`;
    const queueKey = elevator.queue.map((req) => `${req.floor}:${req.direction}`).join(",");
    const combinedKey = `${maxVisible}|${currentKey}|${queueKey}`;

    if (combinedKey === lastQueueKey)
        return;
    lastQueueKey = combinedKey;

    const current = document.getElementById("current-display");
    current.innerHTML = "";

    if (elevator.targetFloor === null) {
        const idle = document.createElement("span");
        idle.className = "queue-empty";
        idle.textContent = "IDLE";
        current.appendChild(idle);
    } else {
        const chip = document.createElement("span");
        chip.className = "queue-chip is-current";

        const floorText = document.createElement("span");
        floorText.textContent = elevator.targetFloor + 1;

        const arrow = document.createElement("span");
        arrow.className = `queue-arrow ${elevator.targetDirection}`;
        arrow.textContent = elevator.targetDirection === "up" ? "▲" : "▼";

        chip.append(floorText, arrow);
        current.appendChild(chip);
    }

    const list = document.getElementById("queue-list");
    list.innerHTML = "";

    if (elevator.queue.length === 0) {
        const empty = document.createElement("span");
        empty.className = "queue-empty";
        empty.textContent = "NO REQUESTS";
        list.appendChild(empty);
        return;
    }

    const visibleRequests = elevator.queue.slice(0, maxVisible);
    for (const req of visibleRequests) {
        const chip = document.createElement("span");
        chip.className = "queue-chip";

        const floorText = document.createElement("span");
        floorText.textContent = req.floor + 1;

        const arrow = document.createElement("span");
        arrow.className = `queue-arrow ${req.direction}`;
        arrow.textContent = req.direction === "up" ? "▲" : "▼";

        chip.append(floorText, arrow);
        list.appendChild(chip);
    }
}

/**
 * Advances the simulation by one animation frame and schedules the next frame.
 *
 * Clamps elapsed frame time to 0.05s to prevent large movement jumps after tab switches or stalls.
 *
 * @param {number} now - Current high-resolution timestamp in milliseconds from `requestAnimationFrame`.
 * @param {number} [lastTime=now] - Previous frame's timestamp in milliseconds.
 */
function simLoop(now, lastTime=now) {
    const rawDelta = (now - lastTime) / 1000;
    const deltaTime = Math.min(rawDelta, 0.05);

    building.elevator.update(deltaTime);
    updateTimeline(building.elevator);
    updateQueueDisplay(building.elevator);
    building.elevator.resize();
    camera.update();
    drawFrame(camera);

    requestAnimationFrame((nextTime) => simLoop(nextTime, now));
}

/**
 * Initializes the elevator simulator scene, UI controls, and event listeners, then starts the animation loop.
 */
async function init() {
    // Create background
    background.build();
    building.build(background.ground);
    shapes.push(background, building);
    createFloorButtons(building);
    createTimeline(building);

    window.addEventListener("resize", resizeCanvas);
    startBtn.addEventListener("click", () => {
        const title = document.getElementsByClassName("start-title");

        startBtn.classList.add("exiting");
        settingsBtn.classList.add("exiting");
        for (const line of title) {
            line.classList.add("exiting");
        }

        startBtn.addEventListener("animationend", async () => {
            console.log("Exit animation done!");

            // Hide start menu overlay
            const startMenu = document.getElementById("start-menu");
            startMenu.style.display = "none";

            await camera.startZoom(getSimCamera(building, background));
            camera.inSimView = true;
            const floorButtonContainer = document.getElementById("floor-buttons");
            floorButtonContainer.classList.add("visible");
            positionFloorButtons(building, camera);

            document.getElementById("timeline").classList.add("visible");
            positionTimeline(building, camera);

            document.getElementById("queue-display").classList.add("visible");
        }, { once: true });
    });

    const elevatorPanel = document.getElementById("elevator-panel");
    elevatorPanel.addEventListener("click", (event) => {
        const btn = event.target.closest(".panel-btn");
        if (!btn)
            return;

        if (btn.dataset.action === "alarm") {
            btn.classList.toggle("flashing");
            return;
        }

        const destinationFloor = Number(btn.dataset.floor);
        if (pendingRequest) {
            building.elevator.setDestination(pendingRequest, destinationFloor);
        }
        closeElevatorPanel();
    });
    document.addEventListener("click", (event) => {
        if (!event.target.closest("#elevator-panel") && !event.target.closest(".direction-btn"))
            closeElevatorPanel();
    });

    settingsBtn.addEventListener("click", openSettings);
    saveBtn.addEventListener("click", () => {
        building.elevator.algorithm = algorithmSelect.value;
        console.log("Algorithm set to:", building.elevator.algorithm);
        closeSettings();
    });

    requestAnimationFrame(simLoop);
}

init();

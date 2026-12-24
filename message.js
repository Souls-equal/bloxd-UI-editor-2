
const ImGui = require("./imgui.js");
const ImGuiTree = require("./imguitree.js");

const { h, render } = ImGuiTree;

const guis = {};
const appState = {};

function getGui(playerId) { // welcome to react layer on your imgui i bashed out in 5 mins :sob:
    if (!guis[playerId]) {
        guis[playerId] = new ImGui(playerId, {
            style: {
                fontMode: "sans",
                textScale: 1.2,
                borderSize: 1,
            },
            showCursor: true,
            canvasDist: 3.4,
            fov: 80,
            hideHud: true,
            maxBoxes: 160,
            cursorOriginMode: "camera",
        });

        appState[playerId] = { //app state
            counter: 0,
        
            float: 0.5,
            int: 25,
        
            dragFloat: 0.25,
            dragInt: 10,
        
            text: "Hello Bloxd!",
            inputInt: 42,
            inputFloat: 3.14,
        
            rgb: [255, 100, 80],
            rgba: [80, 160, 255, 1],
            pickedColor: [100, 200, 120, 1],
        
            sections: {
                basic: true,
                sliders: true,
                drags: false,
                inputs: false,
                colors: false,
                output: true,
            },
        };
    }

    return {
        ui: guis[playerId],
        data: appState[playerId],
    };
}



function buildTree(data) { // ui tree
    const section = (key, label, ...children) =>
        h("Section", {
            label,
            open: data.sections[key],
            onChange: v => data.sections[key] = v,
        }, ...children);

    return h("Window", {
        title: "ImGui Utility Belt",
        options: {
            size: [2.4, 2.5],
            draggable: true,
            collapsible: true,
            resizable: true,
        },
    },

        // Basic
        section("basic", "Basic widgets",

            h("Text", null, "Welcome to ImGuiTree!"),
            h("Text", null, `Counter: ${data.counter}`),

            h("Button", {
                label: "Click me",
                onClick: () => data.counter++,
            }),

            h("Button", {
                label: "Reset counter",
                onClick: () => data.counter = 0,
            }),
        ),

        h("Separator"),

        // Sliders
        section("sliders", "Sliders",

            h("SliderFloat", {
                label: "Float",
                value: data.float,
                min: 0,
                max: 1,
                step: 0.01,
                onChange: v => data.float = v,
            }),

            h("SliderInt", {
                label: "Integer",
                value: data.int,
                min: 0,
                max: 100,
                onChange: v => data.int = v,
            }),

            h("Text", null, `Float: ${data.float.toFixed(2)}`),
            h("Text", null, `Integer: ${data.int}`),
        ),

        h("Separator"),

        // Drag controls
        section("drags", "Drag controls",

            h("DragFloat", {
                label: "Drag float",
                value: data.dragFloat,
                min: 0,
                max: 10,
                speed: 0.01,
                onChange: v => data.dragFloat = v,
            }),

            h("DragInt", {
                label: "Drag integer",
                value: data.dragInt,
                min: 0,
                max: 100,
                onChange: v => data.dragInt = v,
            }),
        ),

        h("Separator"),

        // Inputs
        section("inputs", "Text and numeric inputs",

            h("InputText", {
                label: "Text",
                value: data.text,
                hint: "Enter some text",
                onChange: v => data.text = v,
            }),

            h("InputInt", {
                label: "Integer",
                value: data.inputInt,
                onChange: v => data.inputInt = v,
            }),

            h("InputFloat", {
                label: "Float",
                value: data.inputFloat,
                step: 0.1,
                onChange: v => data.inputFloat = v,
            }),
        ),

        h("Separator"),

        // Colors
        section("colors", "Color editors",

            h("ColorEdit3", {
                label: "RGB",
                value: data.rgb,
                onChange: v => data.rgb = v,
            }),

            h("ColorEdit4", {
                label: "RGBA",
                value: data.rgba,
                onChange: v => data.rgba = v,
            }),

            h("ColorPicker4", {
                value: data.pickedColor,
                onChange: v => data.pickedColor = v,
            }),
        ),

        h("Separator"),

        // Live output
        section("output", "Live output",

            h("Text", null, `Counter: ${data.counter}`),
            h("Text", null, `Float: ${data.float.toFixed(2)}`),
            h("Text", null, `Integer: ${data.int}`),
            h("Text", null, `Drag float: ${data.dragFloat.toFixed(2)}`),
            h("Text", null, `Text: ${data.text}`),
            h("Text", null, `RGB: ${data.rgb.join(", ")}`),
        ),
    );
}

tick = (s) => {
    for (const playerId of api.getPlayerIds()) {
        const { ui, data } = getGui(playerId);

        if (!ui.isOpen) continue;

        ui.pinPlayer();
        render(ui, buildTree(data));
    }
};

onPlayerLeave = (playerId) => {
    guis[playerId]?.destroy();
    delete guis[playerId];
    delete appState[playerId];
};

playerCommand = (playerId, command) => {
    if (command.trim() === "ui") {
        getGui(playerId).ui.toggle();
        return true;
    }
};

onPlayerClick = (playerId, wasAltClick, x, y, z, block, targetEId) => {
    guis[playerId]?.handleClick(targetEId, wasAltClick);
};

onPlayerClickUp = (playerId) => {
    guis[playerId]?.handleClickUp();
};

onPlayerChat = (playerId, message) => {
    if (guis[playerId]?.submitText(message)) return false;
};
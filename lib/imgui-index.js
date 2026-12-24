
const ImGuiTree = require("./imguitree.js");

const { h, setup } = ImGuiTree;

setup({
    gui(playerId){
        return {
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
        }
    },
    state(playerId){
        return {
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
        }
    },
    app(state) {
        const section = (key, label, ...children) =>
            h("Section", {
                label,
                open: state.sections[key],
                onChange: v => state.sections[key] = v,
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
    
            section("basic", "Basic widgets",
    
                h("Text", null, "Welcome to ImGuiTree!"),
                h("Text", null, `Counter: ${state.counter}`),
    
                h("Button", {
                    label: "Click me",
                    onClick: () => state.counter++,
                }),
    
                h("Button", {
                    label: "Reset counter",
                    onClick: () => state.counter = 0,
                }),
            ),
    
            h("Separator"),
    
            section("sliders", "Sliders",
    
                h("SliderFloat", {
                    label: "Float",
                    value: state.float,
                    min: 0,
                    max: 1,
                    step: 0.01,
                    onChange: v => state.float = v,
                }),
    
                h("SliderInt", {
                    label: "Integer",
                    value: state.int,
                    min: 0,
                    max: 100,
                    onChange: v => state.int = v,
                }),
    
                h("Text", null, `Float: ${state.float.toFixed(2)}`),
                h("Text", null, `Integer: ${state.int}`),
            ),
    
            h("Separator"),
    
            section("drags", "Drag controls",
    
                h("DragFloat", {
                    label: "Drag float",
                    value: state.dragFloat,
                    min: 0,
                    max: 10,
                    speed: 0.01,
                    onChange: v => state.dragFloat = v,
                }),
    
                h("DragInt", {
                    label: "Drag integer",
                    value: state.dragInt,
                    min: 0,
                    max: 100,
                    onChange: v => state.dragInt = v,
                }),
            ),
    
            h("Separator"),
    
            section("inputs", "Text and numeric inputs",
    
                h("InputText", {
                    label: "Text",
                    value: state.text,
                    hint: "Enter some text",
                    onChange: v => state.text = v,
                }),
    
                h("InputInt", {
                    label: "Integer",
                    value: state.inputInt,
                    onChange: v => state.inputInt = v,
                }),
    
                h("InputFloat", {
                    label: "Float",
                    value: state.inputFloat,
                    step: 0.1,
                    onChange: v => state.inputFloat = v,
                }),
            ),
    
            h("Separator"),
    
            section("colors", "Color editors",
    
                h("ColorEdit3", {
                    label: "RGB",
                    value: state.rgb,
                    onChange: v => state.rgb = v,
                }),
    
                h("ColorEdit4", {
                    label: "RGBA",
                    value: state.rgba,
                    onChange: v => state.rgba = v,
                }),
    
                h("ColorPicker4", {
                    value: state.pickedColor,
                    onChange: v => state.pickedColor = v,
                }),
            ),
    
            h("Separator"),
    
            section("output", "Live output",
    
                h("Text", null, `Counter: ${state.counter}`),
                h("Text", null, `Float: ${state.float.toFixed(2)}`),
                h("Text", null, `Integer: ${state.int}`),
                h("Text", null, `Drag float: ${state.dragFloat.toFixed(2)}`),
                h("Text", null, `Text: ${state.text}`),
                h("Text", null, `RGB: ${state.rgb.join(", ")}`),
            ),
        );
    }
})
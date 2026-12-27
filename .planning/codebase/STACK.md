# Stack

- **Language:** JavaScript (ES Modules, `"type": "module"`)
- **3D Rendering:** `three` (`^0.180.0`) with `OrbitControls` and `GLTFLoader`
- **Build Tool & Dev Server:** `vite` (`^7.1.12`)
- **Testing:** Built-in Node.js test runner (`node --test tests/road.test.js tests/assets-camera.test.js tests/traffic-physics.test.js`)
- **Target Platform:** Windows 11 desktop browsers with WebGL2
- **Development Hardware Budget:** Intel Core i5 11th gen, NVIDIA RTX 3050 4 GB VRAM, 8 GB DDR4 RAM
- **External Dependencies:** Zero runtime dependencies besides `three`; zero devDependencies besides `vite`.
- **Styling & UI:** Vanilla HTML/CSS pill HUD (`index.html`, `src/style.css`), inline SVG favicon.
- **Version:** `0.3.0` (`package.json`)

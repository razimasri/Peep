# ONNX Runtime Web 1.31.1

Unmodified files of the official npm packages, MIT (see `LICENSE`). They run
the reader model of the maths second opinion (`webui/whiskers/formula-reader.js`)
on WebAssembly, in a browser worker and under Node.

- Package: https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz
  (`dist/ort.wasm.min.mjs`, `dist/ort-wasm-simd-threaded.mjs`,
  `dist/ort-wasm-simd-threaded.wasm`, `dist/ort.node.min.mjs`, `package.json`)
- `node_modules/onnxruntime-common/`: https://registry.npmjs.org/onnxruntime-common/-/onnxruntime-common-1.31.1.tgz
  (`dist/esm/*.js`, `package.json`), MIT. Only `ort.node.min.mjs` imports it, by
  its package name, which is why it sits in a `node_modules` folder.
- Source: https://github.com/microsoft/onnxruntime/tree/v1.31.1/js/web
- Wasm SHA-256: 4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d

The browser loads `ort.wasm.min.mjs` (WebAssembly only: no WebGL or WebGPU
build is shipped). Node loads `ort.node.min.mjs`, which runs the same
WebAssembly with worker threads. The model weights are not part of this folder;
see `webui/vendor/models/README.md`.

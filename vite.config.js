import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file, so a build can be hosted or shared anywhere.
export default defineConfig({ base: './', plugins: [viteSingleFile()] });

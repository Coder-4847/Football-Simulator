import { defineConfig } from 'vitest/config';
export default defineConfig({ base: process.env.VITE_BASE ?? './', build: { target: 'es2022', chunkSizeWarningLimit: 1500 }, test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 } });

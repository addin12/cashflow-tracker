import { configDefaults, defineConfig } from 'vitest/config';

// The sandbox a mutation run (Stryker) leaves in the project must never be picked up as tests.
// Many tests run a whole page in jsdom; with all files at once the default 5 s is not enough on a busy computer (they pass alone in a second or two). Fewer files at once keeps the tests that wait a fixed time from missing it.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, '.stryker-tmp/**'], testTimeout: 20000, maxWorkers: 4 } });

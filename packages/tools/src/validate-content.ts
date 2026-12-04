import { loadContent } from '@vanguard/content';

try {
  const c = loadContent();
  console.log(`content ok ${c.hash}`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

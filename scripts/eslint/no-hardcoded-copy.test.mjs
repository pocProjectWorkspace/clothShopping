// Run with `node scripts/eslint/no-hardcoded-copy.test.mjs` (part of `pnpm test`).
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import rule from './no-hardcoded-copy.mjs';

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run('no-hardcoded-copy', rule, {
  valid: [
    { code: 'const a = <p>{t("bag.title")}</p>;' },
    { code: 'const a = <p>{count} × {title} · {size}</p>;' },
    { code: 'const a = <span>—</span>;' },
    {
      code: 'const a = <input placeholder={t("search.placeholder")} aria-label={t("nav.search")} />;',
    },
    { code: 'const a = <img alt="" title="" />;' },
    { code: 'const a = <p className="text-sm font-bold" data-testid="order-number">{n}</p>;' },
    { code: 'const a = <a href="/c/kurtis">{t("nav.categories")}</a>;' },
    { code: 'const a = <code>{e.action}</code>;' },
  ],
  invalid: [
    { code: 'const a = <p>Hello there</p>;', errors: [{ messageId: 'text' }] },
    { code: 'const a = <h2>Results for “{q}”</h2>;', errors: [{ messageId: 'text' }] },
    {
      code: 'const a = <input placeholder="Coupon code" />;',
      errors: [{ messageId: 'attribute' }],
    },
    { code: 'const a = <button aria-label={"Close"} />;', errors: [{ messageId: 'attribute' }] },
    { code: 'const a = <img alt="A mustard kurta" />;', errors: [{ messageId: 'attribute' }] },
    {
      code: 'const a = <div title={`Quantity, ${title}`} />;',
      errors: [{ messageId: 'attribute' }],
    },
  ],
});

console.log('no-hardcoded-copy: ok');

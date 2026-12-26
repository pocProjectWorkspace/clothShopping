/**
 * Every user-facing string lives in the `en` message file and reaches a component through `t()`
 * (CLAUDE.md, docs/04). This rule flags copy written straight into JSX: text with letters between
 * tags, and literal values for the attributes a shopper hears or reads (`aria-label`,
 * `placeholder`, `title`, `alt`, `aria-description`). Punctuation, numbers and symbols
 * (`×`, `·`, `—`) are fine, as are empty `alt=""` and `title=""`.
 */
const COPY_ATTRIBUTES = new Set(['aria-label', 'aria-description', 'placeholder', 'title', 'alt']);
const LETTERS = /[A-Za-z]{2,}/;

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: 'problem',
    docs: { description: 'User-facing copy must come from t(), not JSX literals' },
    messages: {
      text: 'Hard-coded copy in JSX text; put it in the en message file and render it with t().',
      attribute:
        'Hard-coded copy in the {{name}} attribute; put it in the en message file and render it with t().',
    },
    schema: [],
  },
  create(context) {
    const hasCopy = (value) => typeof value === 'string' && LETTERS.test(value);
    const literalCopy = (node) => {
      if (!node) return false;
      if (node.type === 'Literal') return hasCopy(node.value);
      if (node.type === 'TemplateLiteral') return node.quasis.some((q) => hasCopy(q.value.cooked));
      if (node.type === 'JSXExpressionContainer') return literalCopy(node.expression);
      return false;
    };
    return {
      JSXText(node) {
        if (hasCopy(node.value)) context.report({ node, messageId: 'text' });
      },
      JSXAttribute(node) {
        const name = node.name.type === 'JSXIdentifier' ? node.name.name : null;
        if (!name || !COPY_ATTRIBUTES.has(name)) return;
        if (literalCopy(node.value)) {
          context.report({ node, messageId: 'attribute', data: { name } });
        }
      },
    };
  },
};

export default rule;

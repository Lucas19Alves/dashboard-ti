import js from '@eslint/js'
import vue from 'eslint-plugin-vue'
import globals from 'globals'

// Lint do projeto: erros reais (variável indefinida, import sem uso, código inalcançável) e o básico
// de Vue. Estilo (aspas, ponto e vírgula, espaços) fica como está no código.
export default [
  { ignores: ['dist/**', 'node_modules/**', 'docs/**', 'public/**'] },
  js.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    files: ['**/*.{js,mjs,vue}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, __VERSAO_BUILD__: 'readonly' }
    },
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'vue/multi-word-component-names': 'off',
      'vue/no-mutating-props': 'error',
      // Componente usado no template sem import: o Vue só avisa no console e não mostra nada.
      'vue/no-undef-components': ['error', { ignorePatterns: ['^RouterLink$', '^RouterView$', '^router-link$', '^router-view$', '^component$', '^[Tt]ransition', '^Teleport$', '^KeepAlive$'] }]
    }
  },
  { files: ['scripts/**', '*.config.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['src/workers/**'], languageOptions: { globals: { ...globals.worker } } },
  { files: ['**/*.test.js'], languageOptions: { globals: { ...globals.node } } }
]

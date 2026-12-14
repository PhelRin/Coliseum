# Translating Coliseum

Coliseum's window can be shown in other languages (Settings → Language). English is the
original; Czech (Čeština) is the first translation.

## How it works

A translation is one JSON file in `src/i18n/`, for example `src/i18n/cs.json`. Each entry maps the
English text exactly as it appears in the app to the translated text:

```json
{
  "Create Tournament": "Vytvořit turnaj",
  "{0} wins": "{0} vyhrává"
}
```

- `{0}`, `{1}`, ... stand for values the app fills in (engine names, numbers). Keep every one of
  them in the translation; their order may change.
- Text without an entry stays in English, so a partial translation works.
- Leading and trailing spaces in the English text don't matter.
- Engine names, moves, PGN and engine output are never translated.

## Fixing a translation

Edit the value in the language's JSON file and open a pull request, or post the correction in
an issue: "English text → better translation" is enough.

## Adding a language

1. Copy `src/i18n/cs.json` to `src/i18n/<code>.json` (for example `de.json`) and translate the
   values. Leave the keys (the English) exactly as they are.
2. In `src/i18n/index.js`, import the file and add it to `LANGUAGES` with its own name for the
   language (`de: { label: 'Deutsch', dict: de }`).

## Finding text that is not translated yet

New features bring new text. To list what a translation is missing:

```
npm i --no-save @babel/parser@7 @babel/traverse@7
node scripts/i18n-extract.cjs cs
```

This writes `i18n-missing-cs.json`. Some of the entries are names or technical terms that stay
the same in every language (UCI, PGN, SPRT, engine names); those can be left out.

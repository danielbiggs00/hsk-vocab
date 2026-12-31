# HSK vocab (levels 1-4)

1,992 HSK 1-4 words, served as small JSON batches for an iOS study widget.

- `hsk-words.csv`: the full list (Level, Hanzi, Pinyin, Meaning, Example sentence, Example translation, Synonyms, Antonyms). Synonyms and antonyms are separated by a full-width comma (，) and are blank where a word has none (numbers, particles, measure words and so on).
- `batches/0.json` … `batches/39.json`: the same words in a fixed mixed order, 50 per file. These files are also the record of that order, so do not delete them. Each word is `[hanzi, pinyin, meaning, level, example, translation, synonyms, antonyms]`, where the last two are lists.
- `index.json`: `{count, batchSize, batches}`.
- `related/*.tsv`: the source of the Synonyms and Antonyms columns, one `key<TAB>synonyms<TAB>antonyms` line per word. The key is the hanzi, or `hanzi=meaning` for a hanzi that appears more than once.
- `add_related.py`: writes the related/*.tsv data into the CSV's Synonyms and Antonyms columns.
- `build.py`: updates the batches from the CSV without moving any word (see below).

To change related words: edit `related/*.tsv`, then run `python add_related.py` and `python build.py`.

## Word positions

The widget saves study progress by a word's position (batch × 50 + index), so a position never passes to another word.

- **Add a word:** add its row anywhere in the CSV and run `python build.py`. It goes at the end of the last batch.
- **Correct a word:** edit its row and rebuild. It keeps its position. Change either the hanzi or the pinyin in one build, not both, or it counts as one word removed and one added.
- **Remove a word:** delete its row and rebuild. Its position keeps its last content, with a ninth item, `true`, that marks it as removed. The widget does not read that mark yet, so it still shows the word. Adding the row back clears the mark.

`count` in `index.json` is the number of positions, removed words included. The widget has 40 batches and the total for each level written into its code, so it needs an update when words pass position 1999, and its level totals need one whenever a word is added.

Fetch a batch from `https://raw.githubusercontent.com/danielbiggs00/hsk-vocab/main/batches/<n>.json`.

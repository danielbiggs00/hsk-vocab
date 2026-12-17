# HSK vocab (levels 1-4)

1,992 HSK 1-4 words, served as small JSON batches for an iOS study widget.

- `hsk-words.csv`: the full list (Level, Hanzi, Pinyin, Meaning, Example sentence, Example translation, Synonyms, Antonyms). Synonyms and antonyms are separated by a full-width comma (，) and are blank where a word has none (numbers, particles, measure words and so on).
- `batches/0.json` … `batches/39.json`: the same words in a fixed shuffled order, 50 per file. Each word is `[hanzi, pinyin, meaning, level, example, translation, synonyms, antonyms]`, where the last two are lists.
- `index.json`: `{count, batchSize, batches}`.
- `related/*.tsv`: the source of the Synonyms and Antonyms columns, one `key<TAB>synonyms<TAB>antonyms` line per word. The key is the hanzi, or `hanzi=meaning` for a hanzi that appears more than once.
- `add_related.py`: writes the related/*.tsv data into the CSV's Synonyms and Antonyms columns.
- `build.py`: rebuilds the batches from the CSV. The shuffle depends only on the word count, so the batch order stays the same as long as no words are added or removed.

To change related words: edit `related/*.tsv`, then run `python add_related.py` and `python build.py`.

Fetch a batch from `https://raw.githubusercontent.com/danielbiggs00/hsk-vocab/main/batches/<n>.json`.

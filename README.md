# HSK vocab (levels 1-4)

1,992 HSK 1-4 words, served as small JSON batches for an iOS study widget.

- `hsk-words.csv`: the full list (Level, Hanzi, Pinyin, Meaning, Example sentence, Example translation).
- `batches/0.json` … `batches/39.json`: the same words in a fixed shuffled order, 50 per file. Each word is `[hanzi, pinyin, meaning, level, example, translation]`.
- `index.json`: `{count, batchSize, batches}`.
- `build.py`: rebuilds the batches from the CSV (`python build.py`).

Fetch a batch from `https://raw.githubusercontent.com/danielbiggs00/hsk-vocab/main/batches/<n>.json`.

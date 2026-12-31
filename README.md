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

## Flashcard page

`flashcards/` is a web page that teaches the same words with spaced repetition (FSRS). A word starts as a reading card. Once FSRS expects it to be remembered for a week, the card turns around: it shows the pinyin and meaning, and the characters are drawn stroke by stroke, three times over a silhouette and then from memory. The page is published as a Claude artifact, which is a copy: publish it again after the word list changes.

- `index.html`, `app.js`: the page. `lib/` holds ts-fsrs and Hanzi Writer, both MIT.
- `words.json`, `chars.json`, `strokes/`: built by `python build_flashcards.py` from the CSV. Progress is saved by word id (the first item of each row), so the ids of existing words must not change.
- If a new word uses a character without stroke data, unpack the `hanzi-writer-data` npm package and pass its folder: `python build_flashcards.py path/to/package`.

`flashcards/strokes/*.json` is hanzi-writer-data 2.0.1 regrouped into files of 50 characters on 2026-12-31. It derives from Arphic fonts under the Arphic Public License, see `flashcards/strokes/ARPHICPL.TXT`.

### Handwriting samples

The published page can also show words in real handwriting, from the CASIA-OLHWDB pen data. That data is for academic research by whoever downloads it and is not in this repository: `flashcards/hand/` is ignored by git, and a page that includes it should stay private. To build it, download `Pot1.1Test.zip` from the [CASIA download page](https://nlpr.ia.ac.cn/databases/handwriting/Download.html) and run `python build_handwriting.py Pot1.1Test.zip`. Without it the page works the same, in print only.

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

## Word estimator (`estimator/`)

A web page that estimates how many of the 10,896 HSK 3.0 words, and how many of their 3,088 hanzi, someone knows. It mixes whole-word cards with some single-hanzi cards.

- `index.html`, `app.js`: the page. `estimator.js`: the statistics, with no page code.
- `words.json`: `[hanzi, pinyin, meaning, level, frequency]` per word. Level 7 means levels 7 to 9. Frequency is the Zipf scale times 100.
- `hanzi.json`: the same columns for each different hanzi in those words.
- `build_words.py`: rebuilds `words.json` and `hanzi.json`; its header lists the three inputs. It needs `pip install msgpack`.
- `test_estimator.js`: simulated learners take the test. Run `node test_estimator.js 15`.

Frequencies come from [wordfreq](https://pypi.org/project/wordfreq/) (CC BY-SA 4.0), which includes the freely available SUBTLEX-CH (Cai & Brysbaert, 2010). Meanings outside levels 1 to 4 come from [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) (CC BY-SA 4.0), so both files are under CC BY-SA 4.0 too.

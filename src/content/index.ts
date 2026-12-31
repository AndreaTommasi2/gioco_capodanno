import type { Decks, Question } from '../game/types'
import drawings from './drawings.json'
import facts from './facts.json'
import films from './films.json'
import jokes from './jokes.json'
import mimes from './mimes.json'
import pairs from './pairs.json'
import questionsFile from './questions.json'
import quiz from './quiz.json'
import taboo from './taboo.json'
import who from './who.json'

export const questions: Question[] = questionsFile
/** In ogni mazzo escono prima le carte in testa; quelle in coda sono di riserva. */
export const decks: Decks = { who, quiz, facts, films, jokes, mimes, taboo, drawings, pairs }

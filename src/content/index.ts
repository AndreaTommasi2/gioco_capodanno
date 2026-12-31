import type { Decks, Estimate, Question } from '../game/types'
import drawings from './drawings.json'
import estimatesFile from './estimates.json'
import films from './films.json'
import jokes from './jokes.json'
import mimes from './mimes.json'
import pairs from './pairs.json'
import questionsFile from './questions.json'
import quiz from './quiz.json'
import taboo from './taboo.json'
import who from './who.json'

export const questions: Question[] = questionsFile
export const estimates: Estimate[] = estimatesFile
/** In ogni mazzo escono prima le carte in testa; quelle in coda sono di riserva. */
export const decks: Decks = { who, quiz, films, jokes, mimes, taboo, drawings, pairs }

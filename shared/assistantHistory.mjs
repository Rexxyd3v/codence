export const assistantHistoryTurns = 5
export const assistantQuestionLimit = 1000
export const assistantAnswerLimit = 3000

export function assistantHistory(messages = [], excludeQuestion) {
  const questions = new Map()
  const turns = []
  for (const message of messages) {
    if (message.from === 'you') questions.set(message.id, message.text)
    if (message.from !== 'assistant' || message.error || message.questionId === excludeQuestion)
      continue
    const question = questions.get(message.questionId)?.trim()
    const answer = message.text?.trim()
    if (question && answer) {
      turns.push({
        question: question.slice(0, assistantQuestionLimit),
        answer: answer.slice(0, assistantAnswerLimit),
      })
    }
  }
  return turns.slice(-assistantHistoryTurns)
}

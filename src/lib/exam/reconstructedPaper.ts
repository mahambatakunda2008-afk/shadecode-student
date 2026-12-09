export function paginateExamQuestions<T>(questions: readonly T[], questionsPerPage = 3): T[][] {
  if (!Number.isInteger(questionsPerPage) || questionsPerPage < 1) {
    throw new RangeError("questionsPerPage must be a positive integer");
  }

  const pages: T[][] = [];
  for (let index = 0; index < questions.length; index += questionsPerPage) {
    pages.push(questions.slice(index, index + questionsPerPage));
  }
  return pages;
}

import { describe, expect, it } from 'vitest';
import { extractTopLevelQuestionsFromPages } from './question-extraction';

describe('extractTopLevelQuestionsFromPages', () => {
  it('preserves question boundaries, marks, and page provenance', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 1, text: '1. Solve x + 2 = 7. [3]\n( a ) Show your working.' },
      { pageNumber: 2, text: 'Continue the explanation here.\n2) Explain why the graph has this shape. [4]' },
    ]);

    expect(questions).toHaveLength(2);
    expect(questions[0]).toMatchObject({
      questionNumber: '1',
      marks: 3,
      sourcePageStart: 1,
      sourcePageEnd: 2,
      extractionMethod: 'explicit-numbering',
      extractionConfidence: 0.98,
    });
    expect(questions[1]).toMatchObject({
      questionNumber: '2',
      marks: 4,
      sourcePageStart: 2,
      sourcePageEnd: 2,
      extractionMethod: 'explicit-numbering',
      extractionConfidence: 0.98,
    });
  });

  it('ignores repeated page headers and non-sequential numbered text', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 1, text: '1. Solve the equation. [3]\n1. Page header text\n3. Numbered instruction' },
      { pageNumber: 2, text: '2. Explain your answer. [4]' },
    ]);
    expect(questions.map(question => question.questionNumber)).toEqual(['1', '2']);
    expect(questions[0].questionText).not.toContain('Page header text');
    expect(questions[0].questionText).not.toContain('Numbered instruction');
  });

  it('does not treat common subparts as top-level questions', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: '3. Find the value.\n(a) Hence find y.\n(b) Explain your answer.' },
    ]);

    expect(questions).toHaveLength(1);
    expect(questions[0].questionNumber).toBe('3');
    expect(questions[0].questionText).toContain('(a) Hence find y.');
  });

  it('recognises Cambridge "1 (a)" boundaries and preserves every subpart and total marks', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: '1   (a) State what is meant by a vector quantity.\n(b) A sphere falls through a liquid.\n(i) Determine the SI base units. [3]\n(ii) State an equation. [1]' },
      { pageNumber: 4, text: '(iii) Calculate the weight. [2]\n[Total: 7]' },
      { pageNumber: 5, text: '2   (a) Describe the motion shown.\n(b) Use the graph to determine the acceleration.' },
    ]);

    expect(questions.map(question => question.questionNumber)).toEqual(['1', '2']);
    expect(questions[0]).toMatchObject({
      sourcePageStart: 3,
      sourcePageEnd: 4,
      marks: 7,
      extractionMethod: 'cambridge-numbering',
    });
    expect(questions[0].questionText).toContain('(a) State what is meant');
    expect(questions[0].questionText).toContain('(b) A sphere falls');
    expect(questions[0].questionText).toContain('(iii) Calculate the weight');
    expect(questions[1].questionText).toContain('(a) Describe the motion');
  });


  it('does not mistake cover-page duration or formula-sheet numbering for Question 1', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 1, text: '1 hour 15 minutes\nWrite your name here.' },
      { pageNumber: 2, text: '1 u = 1 kg m s\n1 at 2 = 0.5\nData and formulae' },
      { pageNumber: 3, text: '1 (a) State what is meant by a vector quantity.\n(b) A sphere falls through a liquid.' },
      { pageNumber: 4, text: '2 (a) Define momentum.' },
    ]);
    expect(questions.map(question => question.questionNumber)).toEqual(['1', '2']);
    expect(questions[0].questionText).toContain('(a) State what is meant');
    expect(questions[0].sourcePageStart).toBe(3);
  });

  it('rejoins a Cambridge question number split from its first subpart by PDF layout', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 5, text: '2 (a) Define momentum.\\n(b) Explain the impulse.' },
      { pageNumber: 6, text: 'Continue Question 2.' },
      { pageNumber: 7, text: '3\\n(a) The variation of stress with strain is shown in Fig. 3.1.\\n(b) Calculate the gradient.' },
      { pageNumber: 8, text: 'Continue Question 3.\\n[Total: 12]' },
    ]);

    expect(questions.map(question => question.questionNumber)).toEqual(['2', '3']);
    expect(questions[1]).toMatchObject({
      sourcePageStart: 7,
      sourcePageEnd: 8,
      extractionMethod: 'cambridge-numbering',
      marks: 12,
    });
    expect(questions[1].questionText).toContain('(a) The variation of stress');
  });

  it('removes Cambridge page furniture without losing question starts', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 7, text: '7\\n9702/22/O/N/24\\n© UCLES 2024\\n[Turn over]\\n3\\n(a) Explain the stress-strain graph.\\nDO NOT WRITE IN THIS MARGIN\\n[Total: 4]' },
      { pageNumber: 8, text: '8\\n9702/22/O/N/24\\n© UCLES 2024\\n(b) State the conditions for equilibrium.\\n[Total: 2]' },
    ]);
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ questionNumber: '3', sourcePageStart: 7, sourcePageEnd: 8, marks: 2 });
    expect(questions[0].questionText).not.toContain('DO NOT WRITE IN THIS MARGIN');
    expect(questions[0].questionText).not.toContain('9702/22/O/N/24');
    expect(questions[0].questionText).not.toContain('UCLES');
  });

});

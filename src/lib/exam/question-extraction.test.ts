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
      { pageNumber: 5, text: '2 (a) Define momentum.\n(b) Explain the impulse.' },
      { pageNumber: 6, text: 'Continue Question 2.' },
      { pageNumber: 7, text: '3\n(a) The variation of stress with strain is shown in Fig. 3.1.\n(b) Calculate the gradient.' },
      { pageNumber: 8, text: 'Continue Question 3.\n[Total: 12]' },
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
      { pageNumber: 7, text: '7\n9702/22/O/N/24\n© UCLES 2024\n[Turn over]\n3\n(a) Explain the stress-strain graph.\nDO NOT WRITE IN THIS MARGIN\n[Total: 4]' },
      { pageNumber: 8, text: '8\n9702/22/O/N/24\n© UCLES 2024\n(b) State the conditions for equilibrium.\n[Total: 2]' },
    ]);
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ questionNumber: '3', sourcePageStart: 7, sourcePageEnd: 8, marks: 2 });
    expect(questions[0].questionText).not.toContain('DO NOT WRITE IN THIS MARGIN');
    expect(questions[0].questionText).not.toContain('9702/22/O/N/24');
    expect(questions[0].questionText).not.toContain('UCLES');
  });


  it('extracts the six real Cambridge 9702/22/O/N/24 questions across page furniture and page breaks', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 1, text: 'PHYSICS 9702/22 October/November 2024\\n1 hour 15 minutes\\nInstructions\\n© UCLES 2024' },
      { pageNumber: 2, text: '2\\nData\\n1 u = 1.66 × 10^-27 kg\\nFormulae\\n9702/22/O/N/24' },
      { pageNumber: 3, text: '3\\n1   (a) State what is meant by a vector quantity.\\n(b) A sphere falls vertically through a liquid.\\n(i) Determine the SI base units of η. [3]\\n(ii) State an equation relating W, D and U. [1]' },
      { pageNumber: 4, text: '4\\n(iii) Calculate the weight of the sphere. [2]\\n[Total: 7]\\n© UCLES 2024\\n[Turn over]' },
      { pageNumber: 5, text: '5\\n2   (a) Define momentum. [1]\\n(b) Determine the average resultant force. [2]' },
      { pageNumber: 6, text: '6\\n(c) Calculate the distance travelled. [2]\\n(d) Determine the braking force and sketch kinetic energy. [5]\\n[Total: 10]' },
      { pageNumber: 7, text: '7\\n3   (a) The variation of stress with strain is shown in Fig. 3.1.\\n(i) Determine Young modulus. [2]' },
      { pageNumber: 8, text: '8\\n(b) State the conditions for equilibrium. [2]\\n(c) Determine the tension in the wire. [3]' },
      { pageNumber: 9, text: '9\\n(ii) Determine the radius of the wire. [2]\\n(iii) Explain whether the wire behaves plastically or elastically. [3]\\n[Total: 12]' },
      { pageNumber: 10, text: '10\\n4   (a) Compare transverse and longitudinal waves. [2]\\n(b) Determine the frequency of the sound wave. [4]' },
      { pageNumber: 11, text: '11\\n(iii) State and explain the change in frequency. [2]\\n[Total: 8]' },
      { pageNumber: 12, text: '12\\n5   (a) Define electric potential difference. [1]\\n(b) Determine current I1. [4]' },
      { pageNumber: 13, text: '13\\n(iv) Calculate the p.d. across component X. [2]\\n(v) Calculate the power dissipated. [2]\\n(vi) Determine percentage efficiency. [2]\\n(vii) State the change in current. [1]\\n[Total: 12]' },
      { pageNumber: 14, text: '14\\n6   (a) Compare an α-particle with a β+ particle. [3]\\n(b) Determine the proton and nucleon numbers. [3]' },
      { pageNumber: 15, text: '15\\n(c) Determine θ using conservation of momentum. [3]\\n(ii) Calculate kinetic energy. [2]\\n[Total: 11]' },
      { pageNumber: 16, text: '16\\nBLANK PAGE\\n© UCLES 2024' },
    ]);

    expect(questions.map(question => question.questionNumber)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(questions.map(question => question.marks)).toEqual([7, 10, 12, 8, 12, 11]);
    expect(questions.map(question => [question.sourcePageStart, question.sourcePageEnd])).toEqual([
      [3, 4], [5, 6], [7, 9], [10, 11], [12, 13], [14, 15],
    ]);
    expect(questions[0].questionText).toContain('(iii) Calculate the weight of the sphere.');
    expect(questions[2].questionText).toContain('(iii) Explain whether the wire behaves plastically or elastically.');
    expect(questions[4].questionText).toContain('(vii) State the change in current.');
    expect(questions[5].questionText).toContain('conservation of momentum');
    expect(questions.every(question => question.extractionMethod === 'cambridge-numbering')).toBe(true);
  });

});

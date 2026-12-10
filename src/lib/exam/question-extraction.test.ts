import { describe, expect, it } from 'vitest';
import { assessExtractedTextQuality, extractTopLevelQuestionsFromPages, hasContiguousCambridgeQuestionSequence, matchesDeclaredPaperMarkTotal } from './question-extraction';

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


  it('detects missing Cambridge question boundaries instead of accepting a partial index', () => {
    const complete = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: '1 (a) Define a vector.' },
      { pageNumber: 4, text: '2 (a) Define momentum.' },
      { pageNumber: 5, text: '3 (a) Explain stress.' },
    ]);
    const incomplete = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: '1 (a) Define a vector.' },
      { pageNumber: 4, text: '2 (a) Define momentum.\n4 (a) Explain waves.' },
      { pageNumber: 5, text: '5 (a) Define potential difference.' },
    ]);
    expect(hasContiguousCambridgeQuestionSequence(complete)).toBe(true);
    expect(hasContiguousCambridgeQuestionSequence(incomplete)).toBe(false);
  });

  it('checks extracted question totals against the paper total when all question marks are present', () => {
    const questions = [
      { marks: 7 }, { marks: 10 }, { marks: 12 },
      { marks: 8 }, { marks: 12 }, { marks: 11 },
    ];
    expect(matchesDeclaredPaperMarkTotal(questions, 60)).toBe(true);
    expect(matchesDeclaredPaperMarkTotal(questions.slice(0, 5), 60)).toBe(false);
    expect(matchesDeclaredPaperMarkTotal([{ marks: null }], 60)).toBe(false);
    expect(matchesDeclaredPaperMarkTotal([], 60)).toBe(false);
    expect(matchesDeclaredPaperMarkTotal(questions, null)).toBe(true);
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

  it('does not extend question spans with Cambridge barcode and control-character rows', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: '1 (a) Define a vector.\n[Total: 7]' },
      { pageNumber: 4, text: '* 0000800000004 *\n4\n,\u0001\u0001\u0001\u0001\n© UCLES 2024' },
      { pageNumber: 5, text: '* 0000800000005 *\n5\n,\u0001\u0001\u0001\u0001\n2 (a) Define momentum.' },
      { pageNumber: 6, text: '* 0000800000006 *\n6\n,\u0001\u0001\u0001\u0001\n(b) Explain impulse.' },
      { pageNumber: 7, text: '* 0000800000007 *\n7\n,\u0001\u0001\u0001\u0001\n3 (a) Explain stress.' },
    ]);
    expect(questions.map(question => question.questionNumber)).toEqual(['1', '2', '3']);
    expect(questions.map(question => [question.sourcePageStart, question.sourcePageEnd])).toEqual([
      [3, 3], [5, 6], [7, 7],
    ]);
  });

  it('rejoins a split Cambridge question number before filtering standalone page numbers', () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: '3\n1\n(a) State what is meant by a vector quantity.\n[Total: 7]' },
      { pageNumber: 4, text: '4\n(iii) Calculate the weight of the sphere.\n[Total: 7]' },
      { pageNumber: 5, text: '5\n2\n(a) Define momentum.' },
      { pageNumber: 6, text: '6\n(b) Explain impulse.\n[Total: 10]' },
    ]);
    expect(questions.map(question => question.questionNumber)).toEqual(['1', '2']);
    expect(questions.map(question => [question.sourcePageStart, question.sourcePageEnd])).toEqual([[3, 4], [5, 6]]);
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


  it('reconstructs the six-question structure of the supplied Cambridge 9702/22/O/N/24 paper', () => {
    // Short, verified excerpts from the supplied paper. This is a structural
    // regression fixture, not a copy of the copyrighted question paper.
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 1, text: 'Cambridge International AS & A Level Physics 9702/22/O/N/24\n1 hour 15 minutes\nThe total mark for this paper is 60.' },
      { pageNumber: 2, text: 'Data\nacceleration of free fall g = 9.81 m s-2\nFormulae' },
      { pageNumber: 3, text: '3\n1   (a) State what is meant by a vector quantity.\n(b) A sphere falls vertically through a liquid that has density 830 kg m-3.' },
      { pageNumber: 4, text: '(iii) The volume of the sphere is 4.6 cm3. The drag force D is 0.32 N.\nCalculate the weight of the sphere. [2]\n[Total: 7]\n© UCLES 2024\n[Turn over]' },
      { pageNumber: 5, text: '5\n2   (a) Define momentum.\n(b) A child stands on a scooter on horizontal ground.' },
      { pageNumber: 6, text: '6\n(d) At point B, the child applies the brake with a constant force to maintain a constant velocity.\n[Total: 10]' },
      { pageNumber: 7, text: '7\n3   (a) The variation of stress with strain for a metal P is shown in Fig. 3.1.' },
      { pageNumber: 8, text: '8\n(b) State the conditions necessary for an object to be in equilibrium.' },
      { pageNumber: 9, text: '9\n(ii) The stress in the wire is 1.5 × 10^7 Pa. Determine the radius of the wire.\n[Total: 12]' },
      { pageNumber: 10, text: '10\n4   (a) With reference to the direction of transfer of energy, compare the oscillations of transverse and longitudinal progressive waves.' },
      { pageNumber: 11, text: '11\n(iii) State and explain the change that is made to the frequency of the sound wave.\n[Total: 8]' },
      { pageNumber: 12, text: '12\n5   (a) Define electric potential difference (p.d.).\n(b) A power supply, three resistors and a component X are connected in the circuit shown in Fig. 5.1.' },
      { pageNumber: 13, text: '13\n(iv) Calculate the p.d. across component X. [2]\n[Total: 12]' },
      { pageNumber: 14, text: '14\n6   (a) Compare an α-particle with a β+ particle in terms of their masses and charges.' },
      { pageNumber: 15, text: '15\n(c) Before the α-decay, P is travelling at a constant velocity.\n[Total: 11]' },
      { pageNumber: 16, text: '16\nBLANK PAGE\n© UCLES 2024\nnon-question footer glyphs' },
    ]);

    expect(questions.map(question => question.questionNumber)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(questions.map(question => question.marks)).toEqual([7, 10, 12, 8, 12, 11]);
    expect(matchesDeclaredPaperMarkTotal(questions, 60)).toBe(true);
    expect(questions.map(question => [question.sourcePageStart, question.sourcePageEnd])).toEqual([
      [3, 4], [5, 6], [7, 9], [10, 11], [12, 13], [14, 15],
    ]);
    expect(questions[0].questionText).toContain('vector quantity');
    expect(questions[2].questionText).toContain('stress with strain');
    expect(questions[3].questionText).toContain('transverse and longitudinal progressive waves');
    expect(questions[4].questionText).toContain('component X');
    expect(questions[5].questionText).toContain('α-particle with a β+ particle');
    expect(questions.every(question => question.extractionMethod === 'cambridge-numbering')).toBe(true);
    expect(questions[5].questionText).not.toContain('non-question footer glyphs');
  });

  it('flags flattened mathematical notation without confusing it with question-boundary confidence', () => {
    const quality = assessExtractedTextQuality('The volume is 4.6 cm3 and acceleration is 9.81 m s-2. The stress is 1.5 × 10^7 Pa.');
    expect(quality.qualityFlags).toContain('possible_math_formatting_loss');
    expect(quality.textQualityScore).toBeLessThan(1);
    const clean = assessExtractedTextQuality('State what is meant by a vector quantity.');
    expect(clean).toEqual({ textQualityScore: 1, qualityFlags: [] });
  });

  it('flags replacement and private-use glyphs as extraction damage', () => {
    const quality = assessExtractedTextQuality('Calculate the value � and compare .');
    expect(quality.qualityFlags).toContain('replacement_characters');
    expect(quality.qualityFlags).toContain('private_use_glyphs');
  });

  it('detects repeated glyph runs without flagging ordinary repeated letters', () => {
    const damaged = assessExtractedTextQuality('Question text ──────────');
    expect(damaged.qualityFlags).toContain('repeated_glyphs');
    const ordinary = assessExtractedTextQuality('A correct answer.');
    expect(ordinary.qualityFlags).not.toContain('repeated_glyphs');
    const aligned = assessExtractedTextQuality('Question          text with PDF alignment padding.');
    expect(aligned.qualityFlags).not.toContain('repeated_glyphs');
  });

});

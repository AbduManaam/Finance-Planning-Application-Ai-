import React from 'react';
import { FONT_CHOICES, type FontChoice } from '../theme';
import { ChoiceRow } from './ChoiceRow';

/** The four fonts as a single-choice list, each name drawn in its own font. */
export function FontChoices({
  value,
  names,
  details,
  onChoose,
  testID,
}: {
  value: FontChoice;
  names: Record<FontChoice, string>;
  details: Record<FontChoice, string>;
  onChoose: (font: FontChoice) => void;
  testID: string;
}): React.JSX.Element {
  return (
    <>
      {FONT_CHOICES.map(font => (
        <ChoiceRow
          key={font}
          testID={`${testID}-${font}`}
          label={names[font]}
          detail={details[font]}
          labelFont={font}
          selected={value === font}
          onPress={() => onChoose(font)}
        />
      ))}
    </>
  );
}

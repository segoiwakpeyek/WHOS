import React from 'react';
import { CardSuit } from '../types/game';

interface Props {
  suit: CardSuit;
  size?: number;
  className?: string;
}

export const SuitSymbol: React.FC<Props> = ({ suit, size = 24, className }) => {
  const color = suit === 'heart' || suit === 'diamond' ? '#c65f5f' : '#eceae2';

  switch (suit) {
    case 'spade':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill={color}
          className={className}
          aria-label="Spade"
        >
          <path d="M12 2C9 6.2 4 10.1 4 14.2C4 17 6.2 19 8.8 19C10.2 19 11.2 18.4 11.8 17.6C11.6 19.4 10.8 20.8 9.5 22H14.5C13.2 20.8 12.4 19.4 12.2 17.6C12.8 18.4 13.8 19 15.2 19C17.8 19 20 17 20 14.2C20 10.1 15 6.2 12 2Z" />
        </svg>
      );
    case 'heart':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill={color}
          className={className}
          aria-label="Heart"
        >
          <path d="M12 21.35L10.55 20.03C5.4 15.36 2 12.28 2 8.5C2 5.42 4.42 3 7.5 3C9.24 3 10.91 3.81 12 5.09C13.09 3.81 14.76 3 16.5 3C19.58 3 22 5.42 22 8.5C22 12.28 18.6 15.36 13.45 20.04L12 21.35Z" />
        </svg>
      );
    case 'diamond':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill={color}
          className={className}
          aria-label="Diamond"
        >
          <path d="M12 2L20 12L12 22L4 12L12 2Z" />
        </svg>
      );
    case 'clover':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill={color}
          className={className}
          aria-label="Clover"
        >
          <path d="M12 3C9.9 3 8.2 4.7 8.2 6.8C8.2 7.8 8.6 8.7 9.2 9.4C8.6 9.1 7.9 9 7.2 9C4.9 9 3 10.9 3 13.2C3 15.5 4.9 17.4 7.2 17.4C8.9 17.4 10.4 16.3 11 14.8C10.9 17.5 10.1 19.7 8.8 21.5H15.2C13.9 19.7 13.1 17.5 13 14.8C13.6 16.3 15.1 17.4 16.8 17.4C19.1 17.4 21 15.5 21 13.2C21 10.9 19.1 9 16.8 9C16.1 9 15.4 9.1 14.8 9.4C15.4 8.7 15.8 7.8 15.8 6.8C15.8 4.7 14.1 3 12 3Z" />
        </svg>
      );
  }
};

import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import * as errorReporting from '../src/lib/errorReporting';

const Boom = () => {
  throw new Error('render exploded');
};

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  // React logs the thrown render error; the boundary handling it is the test's subject.
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('Step 3e — error boundary', () => {
  it('MOB-P3-023 a throwing render is reported as fatal and shows Try again', () => {
    const report = jest.spyOn(errorReporting, 'reportError').mockImplementation(() => {});
    const { getByText, queryByText } = render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: 'render exploded' }), true);
    expect(getByText('Something went wrong')).toBeTruthy();
    expect(getByText('Try again')).toBeTruthy();
    expect(queryByText('Fine')).toBeNull();
  });

  it('MOB-P3-024 Try again clears the error and renders the children afresh', () => {
    jest.spyOn(errorReporting, 'reportError').mockImplementation(() => {});
    let shouldThrow = true;
    const MaybeBoom = () => {
      if (shouldThrow) throw new Error('render exploded');
      return <Text>Fine</Text>;
    };
    const view = render(
      <ErrorBoundary>
        <MaybeBoom />
      </ErrorBoundary>,
    );
    expect(view.queryByText('Fine')).toBeNull();
    shouldThrow = false;
    act(() => fireEvent.press(view.getByText('Try again')));
    expect(view.getByText('Fine')).toBeTruthy();
    expect(view.queryByText('Something went wrong')).toBeNull();
  });
});

import styled, { css } from 'styled-components';
import { Dropdown, InputNumber } from '../../ui';
import { WorkspaceActionPopoverClose } from '../workspace/ScBehaviorLensWorkspace';

const focusRing = css`
  outline: 2px solid #4276ff;
  outline-offset: 2px;
`;

export const PopoverAnchor = styled.div`
  position: relative;
`;

export const PopoverCard = styled.div`
  position: ${({ $fixed }) => ($fixed ? 'fixed' : 'absolute')};
  z-index: ${({ $fixed }) => ($fixed ? 400 : 30)};
  ${({
    $fixed, $top, $left, $align
  }) => ($fixed ? `
    top: ${$top}px;
    left: ${$left}px;
  ` : `
    top: calc(100% + 8px);
    ${$align === 'right' ? 'right: 0;' : 'left: 0;'}
  `)}
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: ${({ $width }) => `${$width}px`};
  max-width: ${({ $width, $menu }) => ($menu ? `${$width}px` : 'calc(100vw - 16px)')};
  max-height: ${({ $maxHeight }) => ($maxHeight ? `${$maxHeight}px` : 'none')};
  overflow: hidden;
  border: 1px solid #e5e8f0;
  border-radius: 16px;
  background: #f8f9fe;
  box-shadow: 0 8px 24px rgba(13, 20, 51, 0.12);

  ${({ $menu, $width }) => $menu && css`
    min-width: ${$width}px;
    border-radius: 8px;
    background: #ffffff;
    box-shadow: 0 4px 16px rgba(13, 20, 51, 0.12);
  `}

  &:focus-visible {
    ${focusRing}
  }
`;

export const PopoverClose = styled(WorkspaceActionPopoverClose)`
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 1;

  /* Once Filters and Sorted by wrap under the search box (SearchWrap), the card hangs
     right below its button, which closes it, as do a press outside and Escape. */
  @media (max-width: 720px) {
    display: none;
  }
`;

// Holds the scrolling body and the blur over its top and bottom edges. Isolated, so the
// blur stays under the close button.
export const PopoverBodyFrame = styled.div`
  position: relative;
  isolation: isolate;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
`;

export const PopoverBody = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
`;

export const PopoverFooter = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex: 0 0 auto;
  padding: 16px 12px 16px 24px;
  border-top: 1px solid #e5e8f0;

  @media (max-width: 560px) {
    > .bl-button {
      flex: 1 1 auto;
    }
  }

  @media (max-width: 720px) {
    gap: 8px 10px;
    padding: 12px 16px;
  }
`;

export const FilterSection = styled.section`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: 24px;
  background: #ffffff;
  border-top: 1px solid #e0e2ea;

  &:first-child {
    border-top: 0;
  }

  @media (max-width: 720px) {
    padding: 16px;
  }
`;

export const FilterSectionTitle = styled.h3`
  display: flex;
  align-items: center;
  margin: 0 0 16px;
  color: #0a1551;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.25;

  /* Reserve the corner so long titles never run under the close button. */
  padding-right: 28px;

  @media (max-width: 720px) {
    padding-right: 0;
  }
`;

export const FilterConditionList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const filterConditionRow = css`
  display: grid;
  /* The field fits its longest name, Review Status, with 6px before the arrow. */
  grid-template-columns: 128px 130px minmax(0, 1fr) 24px;
  align-items: center;
  gap: 8px;
`;

// How a condition gives up room in a narrow popup is in sessionFilterConditions.css.
export const FilterCondition = styled.div`
  ${filterConditionRow}
`;

const conditionField = css`
  box-sizing: border-box;
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border: 1px solid #c7c9dc;
  border-radius: 4px;
  color: #0a1551;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;

  &:hover:not(:focus):not(:focus-visible) {
    border-color: #979dc6;
  }
`;

// Magnet Input default (light, not ghost): outline-2 / offset 0, idle
// transparent, hover navy-300 border, focus border-blue-500 + outline-blue-200
// at 50%. Same highlight as Filter dropdowns.
const inputHighlight = css`
  outline-width: 2px;
  outline-style: solid;
  outline-color: transparent;
  outline-offset: 0;

  &:focus,
  &:focus-visible {
    border-color: #0075e3;
    outline-color: rgba(119, 207, 255, 0.5);
  }
`;

// styled(Dropdown) lands on Magnet's trigger. Match the Filters/Sort
// toolbar triggers: 4px corners, 11px inset, label left / caret right.
// Leave Magnet's default focus-within outline/border (the blue highlight).
const conditionDropdown = css`
  && {
    display: flex;
    align-items: center;
    justify-content: space-between;
    /* The arrow's own 6px margin is the whole gap. */
    gap: 0;
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 36px;
    min-height: 36px;
    padding: 0 11px;
    border-radius: 4px;
    font-size: 13px;
    font-weight: 500;
    user-select: none;
    -webkit-user-select: none;
  }

  &&:not(:focus-within) {
    border: 1px solid #c7c9dc;
  }

  &&:hover:not(:focus-within) {
    border-color: #979dc6;
  }

  && > span:first-of-type {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0;
    text-align: left;
    user-select: none;
    -webkit-user-select: none;
  }

  && > :last-child {
    flex: 0 0 auto;
    margin-inline-start: 6px;
    padding: 0;
  }

  && svg {
    width: 16px;
    height: 16px;
  }
`;

export const FilterFieldSelect = styled(Dropdown).attrs({
  rounded: 'none'
})`
  ${conditionDropdown}

  && {
    color: #0a1551;
    background: #f9fafc;
  }
`;

export const FilterOperator = styled.span`
  ${conditionField}
  display: inline-flex;
  align-items: center;
  color: #343c6a;
  font-weight: 400;
  background: #f9fafc;
  user-select: none;
  -webkit-user-select: none;
`;

export const FilterValueInput = styled.input`
  ${conditionField}
  ${inputHighlight}
  background: #ffffff;

  &::placeholder {
    color: #6f76a7;
    font-weight: 400;
  }
`;

export const FilterValueNumber = styled(InputNumber).attrs({
  hideStepButtons: true,
  rounded: 'none'
})`
  && {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 36px;
    min-height: 36px;
    padding: 0 11px;
    border-radius: 4px;
    color: #0a1551;
    background: #ffffff;
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
  }

  &&::placeholder {
    color: #6f76a7;
    font-weight: 400;
  }
`;

export const FilterValueSelect = styled(Dropdown).attrs({
  rounded: 'none'
})`
  ${conditionDropdown}

  && {
    color: ${({ $placeholder }) => ($placeholder ? '#6f76a7' : '#0a1551')};
    font-weight: ${({ $placeholder }) => ($placeholder ? 400 : 500)};
    background: #ffffff;
  }
`;

const filterRemoveHover = css`
  &:hover {
    color: #fa5252;
    background: #fff0f0;
  }
`;

export const FilterConditionRemove = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  color: #6f76a7;
  background: transparent;
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease;

  svg {
    width: 15px;
    height: 15px;
  }

  ${filterRemoveHover}

  &:focus-visible {
    ${focusRing}
  }
`;

/* Same stack as the conditions so "+ Add condition" keeps its 16px title-like
   gap. Flex row: add left, trash "Clear all" right — icon + hover label, no ×. */
export const FilterConditionActions = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`;

export const FilterAddCondition = styled.button`
  padding: 4px 0;
  border: 0;
  color: #0075e3;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  background: transparent;
  cursor: pointer;

  &:hover {
    color: #0066c3;
  }

  &:focus-visible {
    ${focusRing}
  }
`;

export const FilterClearAll = styled.button`
  /* At the right edge also when there is nothing left to add beside it. */
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  color: #6f76a7;
  background: transparent;
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease;
  ${filterRemoveHover}

  svg {
    display: block;
    width: 15px;
    height: 15px;
    pointer-events: none;
  }

  &:focus-visible {
    ${focusRing}
  }
`;

export const FilterHint = styled.p`
  margin: 16px 0 0;
  color: #6f76a7;
  font-size: 12px;
  line-height: 1.45;
`;

export const SortList = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  min-height: 0;
  padding: 4px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
`;

export const SortOptionButton = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 36px;
  padding: 8px 12px;
  border: 0;
  border-radius: 6px;
  color: #0a1551;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
  /* Selected: the project menu's pale blue row and a blue check at the end. */
  background: ${({ $selected }) => ($selected ? '#eef5fe' : 'transparent')};
  cursor: pointer;

  span {
    flex: 0 0 auto;
  }

  .sort-option-check {
    margin-left: auto;
    color: #0075e3;
  }

  &:hover {
    background: ${({ $selected }) => ($selected ? '#eef5fe' : '#f3f3fe')};
  }

  &:focus-visible {
    ${focusRing}
    outline-offset: -2px;
  }

  svg {
    flex: 0 0 auto;
    width: 16px;
    height: 16px;
    color: currentColor;
  }
`;

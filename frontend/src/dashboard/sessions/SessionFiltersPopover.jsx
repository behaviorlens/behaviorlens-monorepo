import React, {
  useCallback, useEffect, useMemo, useRef, useState
} from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { Button, DropdownOption, Tooltip } from '../../ui';
import { IconAngleDown, IconTrashFilled, IconXmark } from '../../ui/icons';
import { listReviewUsers } from '../../services/BehaviorLensService';
import { ReviewerDisplay } from '../review/ReviewInlineControls';
import { loadReviewerFilterOptions, matchesReviewerDirectoryQuery } from '../review/behaviorLensSessionReviewers';
import { loadTaskFilterOptions } from '../evaluation/taskFilterOptions';
import {
  SessionListFade, ToolbarTrigger, ToolbarTriggerBadge, ToolbarTriggerLabel
} from './ScBehaviorLensSessionListPage';
import {
  FilterAddCondition,
  FilterClearAll,
  FilterCondition,
  FilterConditionActions,
  FilterConditionList,
  FilterConditionRemove,
  FilterFieldSelect,
  FilterOperator,
  FilterSection,
  FilterSectionTitle,
  FilterValueInput,
  FilterValueNumber,
  FilterValueSelect,
  PopoverAnchor,
  PopoverBody,
  PopoverBodyFrame,
  PopoverCard,
  PopoverClose,
  PopoverFooter,
} from './ScBehaviorLensSessionPopovers';
import useSessionListPopover from './useSessionListPopover';
import {
  CUSTOM_FIELD_KEYS,
  FILTER_FIELD_BY_KEY,
  REVIEW_FIELD_KEYS,
  SESSION_FIELD_KEYS,
  TASK_FIELD_KEYS
} from './behaviorLensSessionFilters';
import { NOOP } from '../../lib/propDefaults';
import useScrollEdgeFades from '../../lib/useScrollEdgeFades';
import './sessionFilterConditions.css';

// 75% of the original 900px value-column leftover, so the row fills the card.
const FILTER_CARD_WIDTH = 787;
const FILTER_CARD_MAX_HEIGHT = 654;
const FILTER_DROPDOWN_Z_INDEX = 500;
// Magnet medium rows are h-10 (40px). Search sits above the option list; keep
// the empty "Select Reviewer" row plus four people in view, then scroll.
const REVIEWER_MENU_ROW_PX = 40;
const REVIEWER_MENU_VISIBLE_COUNT = 4;
const REVIEWER_MENU_MAX_HEIGHT = REVIEWER_MENU_ROW_PX
  + ((REVIEWER_MENU_VISIBLE_COUNT + 1) * REVIEWER_MENU_ROW_PX);

let nextConditionId = 0;
const createConditionId = () => {
  nextConditionId += 1;
  return `filter-condition-${nextConditionId}`;
};

const SECTIONS = [
  {
    id: 'session',
    title: 'Session Fields',
    clearLabel: 'Session Fields',
    fieldKeys: SESSION_FIELD_KEYS
  },
  {
    id: 'task',
    title: 'Task Fields',
    clearLabel: 'Task Fields',
    fieldKeys: TASK_FIELD_KEYS
  },
  {
    id: 'review',
    title: 'Review Fields',
    clearLabel: 'Review Fields',
    fieldKeys: REVIEW_FIELD_KEYS
  },
  {
    id: 'custom',
    title: 'Custom Fields · UX Issues & Technology',
    clearLabel: 'Custom Fields',
    fieldKeys: CUSTOM_FIELD_KEYS
  }
];

// The popup edits a draft; nothing reaches the URL until Apply filter or until
// the named Saved Filter is successfully created.
const buildDraft = values => Object.keys(values).map(key => ({
  id: createConditionId(),
  key,
  value: values[key]
}));

const draftToValues = draft => draft.reduce((values, condition) => {
  if (condition.value) {
    values[condition.key] = condition.value;
  }
  return values;
}, {});

// Chip × writes the URL immediately. Drop those keys from an already-open
// draft so the condition rows match, without wiping unapplied extra rows.
const dropRemovedAppliedKeys = (draft, previousKeys, nextValues) => {
  const nextKeys = new Set(Object.keys(nextValues));
  const removed = previousKeys.filter(key => !nextKeys.has(key));
  if (removed.length === 0) {
    return draft;
  }
  const removedSet = new Set(removed);
  return draft.filter(condition => !removedSet.has(condition.key));
};

const normalizeReviewerSearch = value => String(value || '').trim().toLocaleLowerCase();

const FilterReviewerValue = ({ id, onChange, value }) => {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setUsersLoading(true);
    listReviewUsers()
      .then(response => {
        if (active) {
          setUsers(Array.isArray(response) ? response : []);
        }
      })
      .catch(() => {
        if (active) {
          setUsers([]);
        }
      })
      .finally(() => {
        if (active) {
          setUsersLoading(false);
        }
      });
    loadReviewerFilterOptions();
    return () => {
      active = false;
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const normalizedQuery = normalizeReviewerSearch(query);
    if (!normalizedQuery) {
      return users;
    }
    return users.filter(user => matchesReviewerDirectoryQuery(user, normalizedQuery));
  }, [query, users]);

  const selectedUser = users.find(user => user.username === value);

  return (
    <FilterValueSelect
      id={id}
      zIndex={FILTER_DROPDOWN_Z_INDEX}
      value={value}
      $placeholder={!value}
      searchable="Search reviewers"
      noResultFoundText="No reviewers found"
      loader={usersLoading}
      placeholder="Select Reviewer"
      aria-label="Reviewer value"
      data-behaviorlens-filter-value="reviewer"
      style={{ maxHeight: `${REVIEWER_MENU_MAX_HEIGHT}px` }}
      onOpenChange={open => open && setQuery('')}
      onSearch={setQuery}
      onChange={onChange}
    >
      <DropdownOption value="">Select Reviewer</DropdownOption>
      {value && !selectedUser && (
        <DropdownOption value={value}>
          <ReviewerDisplay name={value} showAvatar={false} />
        </DropdownOption>
      )}
      {filteredUsers.map(user => (
        <DropdownOption key={user.username} value={user.username}>
          <ReviewerDisplay avatar={user.avatar} name={user.name} />
        </DropdownOption>
      ))}
    </FilterValueSelect>
  );
};

FilterReviewerValue.propTypes = {
  id: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  value: PropTypes.string.isRequired
};

const FilterTaskValue = ({ id, onChange, value }) => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    loadTaskFilterOptions().then(options => {
      if (active) {
        setTasks(options);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const term = query.trim().toLocaleLowerCase();

  return (
    <FilterValueSelect
      id={id}
      zIndex={FILTER_DROPDOWN_Z_INDEX}
      value={value}
      $placeholder={!value}
      searchable="Search tasks"
      noResultFoundText="No tasks found"
      loader={loading}
      placeholder="Select Task"
      aria-label="Task value"
      data-behaviorlens-filter-value="task"
      style={{ maxHeight: `${REVIEWER_MENU_MAX_HEIGHT}px` }}
      onOpenChange={open => open && setQuery('')}
      onSearch={setQuery}
      onChange={onChange}
    >
      <DropdownOption value="">Select Task</DropdownOption>
      {value && !tasks.some(task => task.value === value) && (
        <DropdownOption value={value}>A task</DropdownOption>
      )}
      {tasks.filter(task => task.label.toLocaleLowerCase().includes(term)).map(task => (
        <DropdownOption key={task.value} value={task.value}>{task.label}</DropdownOption>
      ))}
    </FilterValueSelect>
  );
};

FilterTaskValue.propTypes = {
  id: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  value: PropTypes.string.isRequired
};

const useRevealFilterValue = (autoOpen, field, id, onOpened) => {
  useEffect(() => {
    if (!autoOpen) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      const control = (id && document.getElementById(id))
        || document.querySelector(`[data-behaviorlens-filter-value="${field.key}"]`);
      if (!control) {
        return;
      }
      if (typeof control.scrollIntoView === 'function') {
        control.scrollIntoView({ block: 'nearest' });
      }
      control.focus();
      if (field.control === 'text' || field.control === 'number') {
        if (typeof control.select === 'function') {
          control.select();
        }
      } else {
        control.click();
      }
      onOpened();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoOpen, field, id, onOpened]);
};

const ConditionValue = ({
  autoOpen = false, field, id, onChange, onOpened = NOOP, value
}) => {
  useRevealFilterValue(autoOpen, field, id, onOpened);
  if (field.control === 'reviewer') {
    return <FilterReviewerValue id={id} value={value} onChange={onChange} />;
  }
  if (field.control === 'task') {
    return <FilterTaskValue id={id} value={value} onChange={onChange} />;
  }

  if (field.control === 'select') {
    const placeholder = field.placeholder || `Select ${field.label}`;
    return (
      <FilterValueSelect
        id={id}
        zIndex={FILTER_DROPDOWN_Z_INDEX}
        value={value}
        $placeholder={!value}
        placeholder={placeholder}
        aria-label={`${field.label} value`}
        data-behaviorlens-filter-value={field.key}
        onChange={onChange}
      >
        <DropdownOption value="">{placeholder}</DropdownOption>
        {field.options.map(option => (
          <DropdownOption key={option.value} value={option.value}>{option.label}</DropdownOption>
        ))}
      </FilterValueSelect>
    );
  }

  if (field.control === 'number') {
    return (
      <FilterValueNumber
        id={id}
        min={1}
        step={1}
        value={value}
        placeholder={field.placeholder}
        aria-label={`${field.label} value`}
        data-behaviorlens-filter-value={field.key}
        onChange={event => onChange(event.target.value)}
      />
    );
  }

  return (
    <FilterValueInput
      id={id}
      type="text"
      value={value}
      placeholder={field.placeholder}
      aria-label={`${field.label} value`}
      data-behaviorlens-filter-value={field.key}
      onChange={event => onChange(event.target.value)}
    />
  );
};

ConditionValue.propTypes = {
  autoOpen: PropTypes.bool,
  field: PropTypes.object.isRequired,
  id: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  onOpened: PropTypes.func,
  value: PropTypes.string.isRequired
};

const SessionFiltersPopover = ({
  activeFilterCount,
  focusFieldKey = null,
  onApply,
  onClose,
  onFocusFieldConsumed = NOOP,
  onOpen,
  onSaveFilter,
  open,
  saveDisabled = false,
  values
}) => {
  const {
    anchorRef, cardPosition, cardRef, closeAndRestoreFocus, triggerRef
  } = useSessionListPopover({
    align: 'left',
    onClose,
    open,
    width: FILTER_CARD_WIDTH
  });
  const appliedKeysRef = useRef(Object.keys(values));
  const wasOpenRef = useRef(false);
  const [draft, setDraft] = useState(() => buildDraft(values));
  const [valueRevealEpoch, setValueRevealEpoch] = useState(0);

  useEffect(() => {
    const nextKeys = Object.keys(values);
    if (!open) {
      wasOpenRef.current = false;
      appliedKeysRef.current = nextKeys;
      setValueRevealEpoch(0);
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setDraft(buildDraft(values));
      appliedKeysRef.current = nextKeys;
      setValueRevealEpoch(epoch => epoch + 1);
      return;
    }
    const previousKeys = appliedKeysRef.current;
    appliedKeysRef.current = nextKeys;
    if (previousKeys.some(key => !(key in values))) {
      setDraft(previous => dropRemovedAppliedKeys(previous, previousKeys, values));
    }
  }, [open, values]);

  const usedKeys = draft.map(condition => condition.key);
  const { fadeBottom, fadeTop, scrollRef } = useScrollEdgeFades(`${open}:${draft.length}`);

  const addCondition = useCallback(fieldKeys => {
    setDraft(previous => {
      const nextKey = fieldKeys.find(key => !previous.some(condition => condition.key === key));
      return nextKey
        ? [...previous, { id: createConditionId(), key: nextKey, value: '' }]
        : previous;
    });
  }, []);

  const updateCondition = useCallback((index, changes) => {
    setDraft(previous => previous.map((condition, conditionIndex) => {
      if (conditionIndex !== index) {
        return condition;
      }
      const nextKey = changes.key && FILTER_FIELD_BY_KEY.has(changes.key)
        ? changes.key
        : condition.key;
      return { ...condition, ...changes, key: nextKey };
    }));
  }, []);

  const removeCondition = useCallback(index => {
    setDraft(previous => previous.filter((condition, conditionIndex) => conditionIndex !== index));
  }, []);

  // Draft-only, like + Add condition and the per-row ×: nothing reaches the
  // URL until Apply filter. Other sections are left untouched.
  const clearSection = useCallback(sectionId => {
    setDraft(previous => previous.filter(condition => (
      FILTER_FIELD_BY_KEY.get(condition.key)?.section !== sectionId
    )));
  }, []);

  const applyDraft = useCallback(() => {
    onApply(draftToValues(draft));
    closeAndRestoreFocus();
  }, [closeAndRestoreFocus, draft, onApply]);

  const saveDraft = useCallback(() => {
    const draftValues = draftToValues(draft);
    closeAndRestoreFocus();

    // Let the popover finish closing before mounting the naming dialog. Opening
    // both overlays in the same interaction makes the dialog get dismissed by
    // the popover's outside-click/focus cleanup.
    window.requestAnimationFrame(() => onSaveFilter(draftValues));
  }, [closeAndRestoreFocus, draft, onSaveFilter]);

  return (
    <PopoverAnchor ref={anchorRef}>
      <ToolbarTrigger
        type="button"
        ref={triggerRef}
        $open={open}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => (open ? closeAndRestoreFocus() : onOpen())}
      >
        <ToolbarTriggerLabel>
          Filters
          {activeFilterCount > 0 && (
            <ToolbarTriggerBadge aria-label={`${activeFilterCount} active filters`}>
              {activeFilterCount}
            </ToolbarTriggerBadge>
          )}
        </ToolbarTriggerLabel>
        <IconAngleDown aria-hidden="true" />
      </ToolbarTrigger>

      {open && createPortal(
        <PopoverCard
          ref={cardRef}
          role="dialog"
          aria-label="Filter sessions"
          tabIndex={-1}
          $fixed
          $top={cardPosition.top}
          $left={cardPosition.left}
          $width={cardPosition.width || FILTER_CARD_WIDTH}
          $maxHeight={Math.min(FILTER_CARD_MAX_HEIGHT, cardPosition.maxHeight || FILTER_CARD_MAX_HEIGHT)}
        >
          <PopoverClose type="button" aria-label="Close filters" onClick={closeAndRestoreFocus}>
            <IconXmark aria-hidden="true" />
          </PopoverClose>
          <PopoverBodyFrame>
            <PopoverBody ref={scrollRef}>
              {SECTIONS.map(section => {
                const conditions = draft
                  .map((condition, index) => ({ ...condition, index }))
                  .filter(condition => FILTER_FIELD_BY_KEY.get(condition.key)?.section === section.id);
                const availableKeys = section.fieldKeys.filter(key => !usedKeys.includes(key));

                return (
                  <FilterSection key={section.id}>
                    <FilterSectionTitle>
                      {section.title}
                    </FilterSectionTitle>
                    <FilterConditionList className="bl-filter-conditions">
                      {conditions.map(condition => {
                        const field = FILTER_FIELD_BY_KEY.get(condition.key);
                        return (
                          <FilterCondition key={condition.id} className="bl-filter-condition">
                            <FilterFieldSelect
                              id={`behaviorlens-filter-field-${condition.id}`}
                              zIndex={FILTER_DROPDOWN_Z_INDEX}
                              value={condition.key}
                              aria-label="Filter field"
                              onChange={key => {
                                if (!FILTER_FIELD_BY_KEY.has(key) || (
                                  usedKeys.includes(key) && key !== condition.key
                                )) {
                                  return;
                                }
                                updateCondition(condition.index, { key, value: '' });
                              }}
                            >
                              <DropdownOption value={condition.key}>{field.label}</DropdownOption>
                              {availableKeys.map(key => (
                                <DropdownOption key={key} value={key}>
                                  {FILTER_FIELD_BY_KEY.get(key).label}
                                </DropdownOption>
                              ))}
                            </FilterFieldSelect>
                            <FilterOperator data-part="operator">{field.operator}</FilterOperator>
                            <ConditionValue
                              autoOpen={Boolean(valueRevealEpoch && focusFieldKey === condition.key)}
                              field={field}
                              id={`behaviorlens-filter-value-${condition.id}`}
                              value={condition.value}
                              onChange={value => updateCondition(condition.index, { value })}
                              onOpened={onFocusFieldConsumed}
                            />
                            <FilterConditionRemove
                              type="button"
                              aria-label={`Remove ${field.label} filter`}
                              onClick={() => removeCondition(condition.index)}
                            >
                              <IconXmark aria-hidden="true" />
                            </FilterConditionRemove>
                          </FilterCondition>
                        );
                      })}
                      {(availableKeys.length > 0 || conditions.length > 1) && (
                        <FilterConditionActions>
                          {availableKeys.length > 0 && (
                            <FilterAddCondition
                              type="button"
                              onClick={() => {
                                // Adding the last one takes this button away; keep the focus in the popup.
                                if (availableKeys.length === 1) cardRef.current?.focus();
                                addCondition(section.fieldKeys);
                              }}
                            >
                              + Add condition
                            </FilterAddCondition>
                          )}
                          {conditions.length > 1 && (
                            <Tooltip
                              as={FilterClearAll}
                              className="flex"
                              type="button"
                              placement="top"
                              title="Clear all"
                              usePortal
                              aria-label={`Clear all ${section.clearLabel} filters`}
                              onClick={() => clearSection(section.id)}
                            >
                              <IconTrashFilled aria-hidden="true" />
                            </Tooltip>
                          )}
                        </FilterConditionActions>
                      )}
                    </FilterConditionList>
                  </FilterSection>
                );
              })}
            </PopoverBody>
            <SessionListFade aria-hidden="true" $edge="top" $opacity={fadeTop} />
            <SessionListFade aria-hidden="true" $edge="bottom" $opacity={fadeBottom} />
          </PopoverBodyFrame>
          <PopoverFooter>
            <Button onClick={applyDraft}>Apply filter</Button>
            <Button variant="outline" colorStyle="secondary" disabled={saveDisabled} onClick={saveDraft}>
              Save filter
            </Button>
          </PopoverFooter>
        </PopoverCard>,
        document.body
      )}
    </PopoverAnchor>
  );
};

SessionFiltersPopover.propTypes = {
  activeFilterCount: PropTypes.number.isRequired,
  focusFieldKey: PropTypes.string,
  onApply: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  onFocusFieldConsumed: PropTypes.func,
  onOpen: PropTypes.func.isRequired,
  onSaveFilter: PropTypes.func.isRequired,
  open: PropTypes.bool.isRequired,
  saveDisabled: PropTypes.bool,
  values: PropTypes.object.isRequired
};

export default SessionFiltersPopover;

import React from 'react';
import PropTypes from 'prop-types';
import { DropdownOption, Tooltip } from '../../ui';
import {
  IconArrowPointerClickFilled, IconTrashFilled, IconXmark
} from '../../ui/icons';
import {
  MAX_GROUP_RULES, MAX_PROPERTIES, newProperty, newRule
} from './taskCriteria';
import {
  GradingSection,
  GradingSectionCopy,
  GradingSectionHeader,
  GradingSectionTitle,
  GradingSectionTitleRow,
  MatchControl,
  MatchSwitch,
  OptionalBadge,
  Problem,
  PropertyHint,
  PropertyList,
  PropertyRow,
  PropertyWhere,
  RemoveButton,
  RuleActionsBar,
  RuleAddButton,
  RuleClearAll,
  RuleFieldSelect,
  RuleFields,
  RuleItem,
  RuleList,
  RuleOperator,
  RuleSessionButton,
  RuleValueInput,
  RuleValueSelect
} from './ScBehaviorLensTasks';

const FieldChoice = ({
  label, onChange, options, value, variant = 'field'
}) => {
  const Select = variant === 'value' ? RuleValueSelect : RuleFieldSelect;
  return (
    <Select
      value={value}
      aria-label={label}
      onChange={onChange}
    >
      {options.map(([option, text]) => (
        <DropdownOption key={option} value={option}>{text}</DropdownOption>
      ))}
    </Select>
  );
};

FieldChoice.propTypes = {
  label: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.string)).isRequired,
  value: PropTypes.string.isRequired,
  variant: PropTypes.oneOf(['field', 'value'])
};

// Combines URL path vs full URL into one field picker so every rule follows
// Filters' 3-column Field | Operator | Value grid without changing the API format.
const RULE_KINDS = [
  ['url_path', 'Page path'],
  ['url_full', 'Full URL'],
  ['interaction_occurred', 'Element'],
  ['custom_event', 'Site event']
];
const URL_MATCHES = [['equals', 'is'], ['starts_with', 'starts with'], ['contains', 'contains']];
const INTERACTIONS = [['click', 'clicked'], ['change', 'changed'], ['submit', 'submitted']];
const PROPERTY_MATCHES = [['equals', 'is'], ['contains', 'contains']];
const VALUE_KINDS = [['text', 'text'], ['number', 'number'], ['yes_no', 'yes / no']];
const YES_NO = [['true', 'yes'], ['false', 'no']];
const MATCH_OPTIONS = [
  { id: 'all', value: 'all', text: 'All' },
  { id: 'any', value: 'any', text: 'Any' }
];

const kindKeyOf = rule => {
  if (rule.type === 'url_matches') {
    return rule.part === 'url' ? 'url_full' : 'url_path';
  }
  return rule.type;
};

const PropertyFields = ({ onChange, onRemove, property }) => (
  <PropertyRow data-testid="criteria-property">
    <PropertyWhere>where</PropertyWhere>
    <RuleValueInput
      aria-label="Property"
      placeholder="item_id"
      spellCheck={false}
      value={property.name}
      onChange={event => onChange({ ...property, name: event.target.value })}
    />
    <FieldChoice
      label="How the property matches"
      options={PROPERTY_MATCHES}
      value={property.match}
      onChange={match => onChange({ ...property, match })}
    />
    <FieldChoice
      label="Kind of value"
      options={VALUE_KINDS}
      value={property.kind}
      onChange={kind => onChange({ ...property, kind, text: kind === 'yes_no' ? 'true' : '' })}
    />
    {property.kind === 'yes_no' ? (
      <FieldChoice
        label="Property value"
        options={YES_NO}
        value={property.text === 'false' ? 'false' : 'true'}
        variant="value"
        onChange={text => onChange({ ...property, text })}
      />
    ) : (
      <RuleValueInput
        aria-label="Property value"
        placeholder={property.kind === 'number' ? '1' : 'p9'}
        value={property.text}
        onChange={event => onChange({ ...property, text: event.target.value })}
      />
    )}
    <RemoveButton
      type="button"
      aria-label={property.name.trim() ? `Remove ${property.name.trim()}` : 'Remove property'}
      onClick={onRemove}
    >
      <IconXmark aria-hidden="true" />
    </RemoveButton>
  </PropertyRow>
);

PropertyFields.propTypes = {
  onChange: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  property: PropTypes.object.isRequired
};

const CustomEventFields = ({ onChange, rule }) => {
  const setProperties = properties => onChange({ ...rule, properties });
  return (
    <PropertyList>
      <PropertyHint>
        Matches BehaviorLens.track(name, properties) sent by your site.
      </PropertyHint>
      {rule.properties.map(property => (
        <PropertyFields
          key={property.id}
          property={property}
          onChange={next => setProperties(
            rule.properties.map(item => (item.id === property.id ? next : item))
          )}
          onRemove={() => setProperties(rule.properties.filter(item => item.id !== property.id))}
        />
      ))}
      {rule.properties.length < MAX_PROPERTIES && (
        <div>
          <RuleAddButton
            type="button"
            onClick={() => setProperties([...rule.properties, newProperty()])}
          >
            + Add event property
          </RuleAddButton>
        </div>
      )}
    </PropertyList>
  );
};

CustomEventFields.propTypes = {
  onChange: PropTypes.func.isRequired,
  rule: PropTypes.object.isRequired
};

const RuleEditor = ({
  onChange, onPick, onRemove, problem = '', rule
}) => {
  const kindKey = kindKeyOf(rule);
  const handleKindChange = nextKind => {
    if (nextKind === kindKey) return;
    if (nextKind === 'url_path' || nextKind === 'url_full') {
      const part = nextKind === 'url_full' ? 'url' : 'path';
      if (rule.type === 'url_matches') {
        onChange({ ...rule, part });
      } else {
        onChange({ ...newRule('url_matches'), id: rule.id, part });
      }
      return;
    }
    onChange({ ...newRule(nextKind), id: rule.id });
  };

  return (
    <RuleItem $problem={Boolean(problem)} data-testid="criteria-rule">
      <RuleFields>
        <FieldChoice
          label="Kind of rule"
          options={RULE_KINDS}
          value={kindKey}
          onChange={handleKindChange}
        />
        {rule.type === 'url_matches' && (
          <>
            <FieldChoice
              label="How the address matches"
              options={URL_MATCHES}
              value={rule.match}
              onChange={match => onChange({ ...rule, match })}
            />
            <RuleValueInput
              $problem={Boolean(problem)}
              aria-label="Address"
              placeholder={rule.part === 'path' ? '/cart' : 'https://…'}
              value={rule.value}
              onChange={event => onChange({ ...rule, value: event.target.value })}
            />
          </>
        )}
        {rule.type === 'interaction_occurred' && (
          <>
            <FieldChoice
              label="Interaction"
              options={INTERACTIONS}
              value={rule.interaction}
              onChange={interaction => onChange({ ...rule, interaction })}
            />
            <RuleValueInput
              $hasAction
              $problem={Boolean(problem)}
              aria-label="Element selector"
              placeholder={'[data-testid="add-to-cart"]'}
              rightSection={(
                <Tooltip
                  as={RuleSessionButton}
                  type="button"
                  placement="top"
                  title="Choose from a session"
                  usePortal
                  aria-label="Choose from a session"
                  onClick={() => onPick(rule)}
                >
                  <IconArrowPointerClickFilled aria-hidden="true" />
                </Tooltip>
              )}
              rightSectionPointerEvents="all"
              rightSectionWidth={34}
              spellCheck={false}
              value={rule.selector}
              onChange={event => onChange({ ...rule, selector: event.target.value })}
            />
          </>
        )}
        {rule.type === 'custom_event' && (
          <>
            <RuleOperator>reported</RuleOperator>
            <RuleValueInput
              $problem={Boolean(problem)}
              aria-label="Event name"
              placeholder="order_placed"
              spellCheck={false}
              value={rule.name}
              onChange={event => onChange({ ...rule, name: event.target.value })}
            />
          </>
        )}
        <RemoveButton
          type="button"
          aria-label="Remove this rule"
          onClick={onRemove}
        >
          <IconXmark aria-hidden="true" />
        </RemoveButton>
      </RuleFields>
      {rule.type === 'custom_event' && <CustomEventFields rule={rule} onChange={onChange} />}
      {problem && <Problem role="alert">{problem}</Problem>}
    </RuleItem>
  );
};

RuleEditor.propTypes = {
  onChange: PropTypes.func.isRequired,
  onPick: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  problem: PropTypes.string,
  rule: PropTypes.object.isRequired
};

// Builds success or failure criteria. `group` comes from groupFromCriteria() and
// `problems` from criteriaProblems(); onPick opens the dialog that fills a rule from a
// recorded session.
const CriteriaEditor = ({
  description = '',
  group,
  label,
  onChange,
  onPick,
  optional = false,
  problems,
  title = '',
  titleId = undefined
}) => {
  const setRules = rules => onChange({ ...group, rules });
  const full = group.rules.length >= MAX_GROUP_RULES;
  const showMatchSwitch = group.rules.length > 1;
  const groupProblem = problems[group.id];

  const matchSwitch = showMatchSwitch && (
    <MatchControl>
      <span>Match</span>
      <MatchSwitch
        size="small"
        name={`criteria-mode-${group.id}`}
        aria-label="How the rules combine"
        options={MATCH_OPTIONS}
        selected={group.mode}
        onChange={mode => onChange({ ...group, mode })}
      />
      <span>rules</span>
    </MatchControl>
  );

  return (
    <GradingSection aria-labelledby={titleId} aria-label={titleId ? undefined : label}>
      {title && (
        <GradingSectionHeader>
          <GradingSectionTitleRow>
            <GradingSectionTitle id={titleId}>{title}</GradingSectionTitle>
            {optional && <OptionalBadge>Optional</OptionalBadge>}
          </GradingSectionTitleRow>
          {matchSwitch}
        </GradingSectionHeader>
      )}
      {/* A problem with the whole group replaces its description, as a field's does its hint. */}
      {(groupProblem || description) && (
        <GradingSectionCopy $problem={Boolean(groupProblem)} role={groupProblem ? 'alert' : undefined}>
          {groupProblem || description}
        </GradingSectionCopy>
      )}
      {!title && matchSwitch}
      {group.rules.length > 0 && (
        <RuleList>
          {group.rules.map(rule => (
            <RuleEditor
              key={rule.id}
              rule={rule}
              problem={problems[rule.id]}
              onChange={next => setRules(
                group.rules.map(item => (item.id === rule.id ? next : item))
              )}
              onPick={onPick}
              onRemove={() => setRules(group.rules.filter(item => item.id !== rule.id))}
            />
          ))}
        </RuleList>
      )}
      <RuleActionsBar>
        <RuleAddButton
          type="button"
          disabled={full}
          onClick={() => setRules([...group.rules, newRule('url_matches')])}
        >
          + Add rule
        </RuleAddButton>
        {group.rules.length > 1 && (
          <Tooltip
            as={RuleClearAll}
            type="button"
            placement="top"
            title="Clear all"
            usePortal
            aria-label={`Clear all ${label}`}
            onClick={() => setRules([])}
          >
            <IconTrashFilled aria-hidden="true" />
          </Tooltip>
        )}
      </RuleActionsBar>
    </GradingSection>
  );
};

CriteriaEditor.propTypes = {
  description: PropTypes.string,
  group: PropTypes.object.isRequired,
  label: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  onPick: PropTypes.func.isRequired,
  optional: PropTypes.bool,
  problems: PropTypes.objectOf(PropTypes.string).isRequired,
  title: PropTypes.string,
  titleId: PropTypes.string
};

export default CriteriaEditor;

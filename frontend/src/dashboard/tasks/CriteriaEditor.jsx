import React from 'react';
import PropTypes from 'prop-types';
import {
  Button, Dropdown, DropdownOption, InputText
} from '../../ui';
import { IconPlus, IconXmark } from '../../ui/icons';
import { ProjectActions } from '../project/ScBehaviorLensProject';
import {
  MAX_GROUP_LEVEL, MAX_GROUP_RULES, MAX_PROPERTIES, newNestedGroup, newProperty, newRule, PROPERTY_NAMES
} from './taskCriteria';
import {
  Group, GroupHeader, Problem, PropertyRow, RemoveButton, RuleFields, RuleItem
} from './ScBehaviorLensTasks';

const Choice = ({
  label, onChange, options, value
}) => (
  <Dropdown size="small" value={value} aria-label={label} onChange={onChange}>
    {options.map(([option, text]) => (
      <DropdownOption key={option} value={option}>{text}</DropdownOption>
    ))}
  </Dropdown>
);

Choice.propTypes = {
  label: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.string)).isRequired,
  value: PropTypes.string.isRequired
};

const RULE_TYPES = [
  ['url_matches', 'They open a page'],
  ['interaction_occurred', 'They use an element'],
  ['custom_event', 'The site reports an event']
];
const URL_PARTS = [['path', 'whose path'], ['url', 'whose full address']];
const URL_MATCHES = [['equals', 'is'], ['starts_with', 'starts with'], ['contains', 'contains']];
const INTERACTIONS = [['click', 'click'], ['change', 'change'], ['submit', 'submit']];
const PROPERTY_MATCHES = [['equals', 'is'], ['contains', 'contains']];
const VALUE_KINDS = [['text', 'text'], ['number', 'number'], ['yes_no', 'yes or no']];
const YES_NO = [['true', 'yes'], ['false', 'no']];
const PROPERTY_OPTIONS = PROPERTY_NAMES.map(name => [name, name]);

const PropertyFields = ({ onChange, onRemove, property }) => (
  <PropertyRow data-testid="criteria-property">
    where
    <Choice
      label="Property"
      options={PROPERTY_OPTIONS}
      value={property.name}
      onChange={name => onChange({ ...newProperty(name), id: property.id })}
    />
    <Choice
      label="How the property matches"
      options={PROPERTY_MATCHES}
      value={property.match}
      onChange={match => onChange({ ...property, match })}
    />
    <Choice
      label="Kind of value"
      options={VALUE_KINDS}
      value={property.kind}
      onChange={kind => onChange({ ...property, kind, text: kind === 'yes_no' ? 'true' : '' })}
    />
    {property.kind === 'yes_no' ? (
      <Choice
        label="Property value"
        options={YES_NO}
        value={property.text === 'false' ? 'false' : 'true'}
        onChange={text => onChange({ ...property, text })}
      />
    ) : (
      <InputText
        size="small"
        aria-label="Property value"
        placeholder={property.kind === 'number' ? '1' : 'p9'}
        value={property.text}
        onChange={event => onChange({ ...property, text: event.target.value })}
      />
    )}
    <RemoveButton type="button" aria-label={`Remove ${property.name}`} onClick={onRemove}>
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
    <>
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
          <Button
            variant="ghost"
            colorStyle="secondary"
            startIcon={IconPlus}
            onClick={() => setProperties([...rule.properties, newProperty()])}
          >
            Only with certain details
          </Button>
        </div>
      )}
    </>
  );
};

CustomEventFields.propTypes = {
  onChange: PropTypes.func.isRequired,
  rule: PropTypes.object.isRequired
};

const RuleEditor = ({
  onChange, onRemove, problem = '', rule
}) => (
  <RuleItem $problem={Boolean(problem)} data-testid="criteria-rule">
    <RuleFields>
      <Choice
        label="Kind of rule"
        options={RULE_TYPES}
        value={rule.type}
        onChange={type => {
          if (type !== rule.type) onChange({ ...newRule(type), id: rule.id });
        }}
      />
      {rule.type === 'url_matches' && (
        <>
          <Choice
            label="Part of the address"
            options={URL_PARTS}
            value={rule.part}
            onChange={part => onChange({ ...rule, part })}
          />
          <Choice
            label="How the address matches"
            options={URL_MATCHES}
            value={rule.match}
            onChange={match => onChange({ ...rule, match })}
          />
          <InputText
            size="small"
            aria-label="Address"
            placeholder={rule.part === 'path' ? '/cart' : 'https://…'}
            value={rule.value}
            onChange={event => onChange({ ...rule, value: event.target.value })}
          />
        </>
      )}
      {rule.type === 'interaction_occurred' && (
        <>
          <Choice
            label="Interaction"
            options={INTERACTIONS}
            value={rule.interaction}
            onChange={interaction => onChange({ ...rule, interaction })}
          />
          <InputText
            size="small"
            aria-label="Element selector"
            placeholder={'[data-testid="add-to-cart"]'}
            spellCheck={false}
            value={rule.selector}
            onChange={event => onChange({ ...rule, selector: event.target.value })}
          />
        </>
      )}
      {rule.type === 'custom_event' && (
        <InputText
          size="small"
          aria-label="Event name"
          placeholder="order_placed"
          spellCheck={false}
          value={rule.name}
          onChange={event => onChange({ ...rule, name: event.target.value })}
        />
      )}
      <RemoveButton type="button" aria-label="Remove this rule" onClick={onRemove}>
        <IconXmark aria-hidden="true" />
      </RemoveButton>
    </RuleFields>
    {rule.type === 'custom_event' && <CustomEventFields rule={rule} onChange={onChange} />}
    {problem && <Problem>{problem}</Problem>}
  </RuleItem>
);

RuleEditor.propTypes = {
  onChange: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  problem: PropTypes.string,
  rule: PropTypes.object.isRequired
};

// Builds success or failure criteria. `group` comes from groupFromCriteria() and
// `problems` from criteriaProblems(); onPick opens the dialog that takes a rule from a
// recorded session.
const CriteriaEditor = ({
  group, label, level = 1, onChange, onPick, onRemove = null, problems
}) => {
  const setRules = rules => onChange({ ...group, rules });
  const full = group.rules.length >= MAX_GROUP_RULES;
  const nested = level > 1;
  return (
    <Group $nested={nested} aria-label={label} data-testid={nested ? 'criteria-group' : undefined}>
      {(nested || group.rules.length > 1) && (
        <GroupHeader>
          <Choice
            label="How the rules combine"
            options={[['all', 'All'], ['any', 'Any']]}
            value={group.mode}
            onChange={mode => onChange({ ...group, mode })}
          />
          {group.mode === 'all' ? 'of these must happen' : 'one of these is enough'}
          {nested && (
            <RemoveButton type="button" aria-label="Remove this group" onClick={onRemove}>
              <IconXmark aria-hidden="true" />
            </RemoveButton>
          )}
        </GroupHeader>
      )}
      {problems[group.id] && <Problem>{problems[group.id]}</Problem>}
      {group.rules.map(rule => {
        const change = next => setRules(
          group.rules.map(item => (item.id === rule.id ? next : item))
        );
        const remove = () => setRules(group.rules.filter(item => item.id !== rule.id));
        return rule.type === 'group' ? (
          <CriteriaEditor
            key={rule.id}
            group={rule}
            label={`${label}, group`}
            level={level + 1}
            problems={problems}
            onChange={change}
            onPick={onPick}
            onRemove={remove}
          />
        ) : (
          <RuleEditor
            key={rule.id}
            rule={rule}
            problem={problems[rule.id]}
            onChange={change}
            onRemove={remove}
          />
        );
      })}
      <ProjectActions>
        <Button
          variant="outline"
          colorStyle="secondary"
          startIcon={IconPlus}
          disabled={full}
          onClick={() => setRules([...group.rules, newRule('url_matches')])}
        >
          Add a rule
        </Button>
        {!nested && (
          <Button
            variant="outline"
            colorStyle="secondary"
            disabled={full}
            onClick={onPick}
          >
            Choose from a session
          </Button>
        )}
        {level < MAX_GROUP_LEVEL && group.rules.length > 0 && (
          <Button
            variant="ghost"
            colorStyle="secondary"
            disabled={full}
            onClick={() => setRules([...group.rules, newNestedGroup()])}
          >
            Add a group
          </Button>
        )}
      </ProjectActions>
    </Group>
  );
};

CriteriaEditor.propTypes = {
  group: PropTypes.object.isRequired,
  label: PropTypes.string.isRequired,
  level: PropTypes.number,
  onChange: PropTypes.func.isRequired,
  onPick: PropTypes.func.isRequired,
  onRemove: PropTypes.func,
  problems: PropTypes.objectOf(PropTypes.string).isRequired
};

export default CriteriaEditor;

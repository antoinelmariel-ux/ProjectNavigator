import React from '../../react.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import {
  COMMITTEE_NUMBER_OPERATORS,
  RISK_CONDITION_LEVELS,
  RISK_CONDITION_METRICS,
  RULE_CONDITION_OPERATORS,
  TEAM_CONDITION_METRICS,
  TEAM_CONDITION_OPERATORS
} from '../../utils/committeeConditions.js';

const FIELD_CLASS = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500';
const LABEL_CLASS = 'mb-1 block text-xs font-medium text-gray-600';

const RISK_METRIC_KEYS = { score: 'riskMetricScore', count: 'riskMetricCount' };
const RISK_LEVEL_KEYS = { '': 'riskLevelAny', low: 'riskLevelLow', medium: 'riskLevelMedium', high: 'riskLevelHigh' };
const TEAM_METRIC_KEYS = { count: 'teamsMetricCount', team: 'teamsMetricTeam' };
const RULE_OPERATOR_KEYS = { triggered: 'ruleTriggered', not_triggered: 'ruleNotTriggered' };
const TEAM_OPERATOR_KEYS = { includes: 'teamIncludes', not_includes: 'teamNotIncludes' };

// Les champs d'une condition sur l'analyse (committeeConditions.js) : règle déclenchée, risques
// identifiés, équipes impliquées. Rendus dans `ConditionGroupsEditor` à la place des champs
// « question / opérateur / valeur ».
export const CommitteeAnalysisConditionFields = ({ idPrefix, condition, ruleOptions = [], teamOptions = [], onFieldChange }) => {
  const { t } = useTranslation();
  const label = (key) => t(`committeeSessions.triggerCriteria.${key}`);

  const renderSelect = (field, value, options, labelKey) => {
    const id = `${idPrefix}-${field}`;
    return (
      <div>
        <label htmlFor={id} className={LABEL_CLASS}>{label(labelKey)}</label>
        <select id={id} value={value} onChange={(event) => onFieldChange(field, event.target.value)} className={FIELD_CLASS}>
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    );
  };

  const renderNumberComparison = (min) => (
    <>
      {renderSelect(
        'operator',
        condition.operator,
        COMMITTEE_NUMBER_OPERATORS.map((operator) => ({ value: operator, label: label(`operators.${operator}`) })),
        'operatorLabel'
      )}
      <div>
        <label htmlFor={`${idPrefix}-value`} className={LABEL_CLASS}>{label('thresholdLabel')}</label>
        <input
          id={`${idPrefix}-value`}
          type="number"
          min={min}
          step={condition.type === 'risk' && condition.metric === 'score' ? '0.5' : '1'}
          value={condition.value ?? ''}
          onChange={(event) => onFieldChange('value', event.target.value)}
          className={FIELD_CLASS}
        />
      </div>
    </>
  );

  const withPlaceholder = (options, emptyLabelKey) => [
    { value: '', label: t('backOffice.main.selectPlaceholder') },
    ...(options.length === 0 ? [{ value: '__none__', label: label(emptyLabelKey), disabled: true }] : options)
  ];

  let fields = null;
  let isIncomplete = false;

  if (condition.type === 'rule') {
    isIncomplete = !condition.ruleId;
    fields = (
      <>
        {renderSelect('ruleId', condition.ruleId, withPlaceholder(ruleOptions, 'noRule'), 'ruleLabel')}
        {renderSelect(
          'operator',
          condition.operator,
          RULE_CONDITION_OPERATORS.map((operator) => ({ value: operator, label: label(RULE_OPERATOR_KEYS[operator]) })),
          'ruleStateLabel'
        )}
      </>
    );
  } else if (condition.type === 'risk') {
    isIncomplete = condition.value === '';
    fields = (
      <>
        {renderSelect(
          'metric',
          condition.metric,
          RISK_CONDITION_METRICS.map((metric) => ({ value: metric, label: label(RISK_METRIC_KEYS[metric]) })),
          'riskMetricLabel'
        )}
        {renderSelect(
          'level',
          condition.level,
          RISK_CONDITION_LEVELS.map((level) => ({ value: level, label: label(RISK_LEVEL_KEYS[level]) })),
          'riskLevelLabel'
        )}
        {renderNumberComparison('0')}
      </>
    );
  } else if (condition.type === 'teams') {
    const metricSelect = renderSelect(
      'metric',
      condition.metric,
      TEAM_CONDITION_METRICS.map((metric) => ({ value: metric, label: label(TEAM_METRIC_KEYS[metric]) })),
      'teamsMetricLabel'
    );
    if (condition.metric === 'team') {
      isIncomplete = !condition.teamId;
      fields = (
        <>
          {metricSelect}
          {renderSelect('teamId', condition.teamId, withPlaceholder(teamOptions, 'noTeam'), 'teamLabel')}
          {renderSelect(
            'operator',
            condition.operator,
            TEAM_CONDITION_OPERATORS.map((operator) => ({ value: operator, label: label(TEAM_OPERATOR_KEYS[operator]) })),
            'teamStateLabel'
          )}
        </>
      );
    } else {
      isIncomplete = condition.value === '';
      fields = (
        <>
          {metricSelect}
          {renderNumberComparison('0')}
        </>
      );
    }
  }

  return (
    <div className="space-y-2" data-testid={`${idPrefix}-analysis`}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">{fields}</div>
      {isIncomplete && (
        <p className="text-xs text-amber-700">{label('incompleteHint')}</p>
      )}
    </div>
  );
};

export default CommitteeAnalysisConditionFields;

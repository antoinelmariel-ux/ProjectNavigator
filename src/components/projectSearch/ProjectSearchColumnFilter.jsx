import React, { useState } from '../../react.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { foldSearchText } from '../../utils/adminProjectSearch.js';
import { EMPTY_FILTER_VALUE, formatProjectSearchNumber, listColumnFilterValues } from '../../utils/projectSearch.js';

const INPUT_CLASS = 'w-full rounded-lg border border-gray-300 px-3 py-1.5 text-sm';
// Au-delà, une liste de valeurs (porteurs, équipes…) se filtre avant de se cocher.
const FILTER_SEARCH_THRESHOLD = 8;

// Le filtre d'une colonne, tel qu'il s'affiche dans le panneau « Filtres », dans l'en-tête de la
// colonne et dans « Personnaliser le tableau » (filtre enregistré). `idPrefix` distingue les
// trois, qui peuvent être à l'écran en même temps.
export const ColumnFilter = ({ column, kind, rows, filter, onChange, label, idPrefix = 'project-search-filter', hideLegend = false }) => {
  const { t, language } = useTranslation();
  const id = `${idPrefix}-${column.id}`;
  const safeFilter = filter || {};
  const [optionQuery, setOptionQuery] = useState('');

  if (kind === 'enum') {
    const options = listColumnFilterValues(rows, column.id);
    const selected = Array.isArray(safeFilter.values) ? safeFilter.values : [];
    const needle = foldSearchText(optionQuery).trim();
    const visibleOptions = needle
      ? options.filter((option) => selected.includes(option.value) || foldSearchText(option.value === EMPTY_FILTER_VALUE ? t('projectSearch.emptyValue') : option.value).includes(needle))
      : options;
    const toggle = (value) => {
      const next = selected.includes(value) ? selected.filter((entry) => entry !== value) : [...selected, value];
      onChange({ values: next });
    };
    return (
      <fieldset className="space-y-1" data-testid={id}>
        <legend className={hideLegend ? 'sr-only' : 'text-sm font-medium text-gray-700'}>{label}</legend>
        {options.length > FILTER_SEARCH_THRESHOLD && (
          <input
            type="search"
            value={optionQuery}
            onChange={(event) => setOptionQuery(event.target.value)}
            placeholder={t('projectSearch.filters.searchValues', { count: options.length })}
            aria-label={t('projectSearch.filters.searchValuesAria', { name: label })}
            className={INPUT_CLASS}
          />
        )}
        {options.length === 0 ? (
          <p className="text-xs text-gray-500">{t('projectSearch.filters.noValue')}</p>
        ) : visibleOptions.length === 0 ? (
          <p className="text-xs text-gray-500">{t('projectSearch.filters.noMatchingValue')}</p>
        ) : (
          <ul className="max-h-48 space-y-1 overflow-y-auto pr-1">
            {visibleOptions.map((option) => {
              const optionId = `${id}-${option.value}`;
              return (
                <li key={option.value}>
                  <label htmlFor={optionId} className="flex items-center gap-2 text-sm text-gray-700">
                    <input id={optionId} type="checkbox" checked={selected.includes(option.value)} onChange={() => toggle(option.value)} className="h-4 w-4 rounded border-gray-300 text-blue-600" />
                    <span className="min-w-0 flex-1 truncate">{option.value === EMPTY_FILTER_VALUE ? t('projectSearch.emptyValue') : option.value}</span>
                    <span className="text-xs text-gray-500">{formatProjectSearchNumber(option.count, language)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>
    );
  }

  if (kind === 'date' || kind === 'number') {
    const [fromKey, toKey] = kind === 'date' ? ['from', 'to'] : ['min', 'max'];
    const type = kind === 'date' ? 'date' : 'number';
    return (
      <fieldset className="space-y-1" data-testid={id}>
        <legend className={hideLegend ? 'sr-only' : 'text-sm font-medium text-gray-700'}>{label}</legend>
        <div className="grid grid-cols-2 gap-2">
          <label htmlFor={`${id}-from`} className="space-y-1">
            <span className="block text-xs text-gray-600">{t(kind === 'date' ? 'projectSearch.filters.from' : 'projectSearch.filters.min')}</span>
            <input id={`${id}-from`} type={type} step="any" value={safeFilter[fromKey] || ''} onChange={(event) => onChange({ ...safeFilter, [fromKey]: event.target.value })} className={INPUT_CLASS} />
          </label>
          <label htmlFor={`${id}-to`} className="space-y-1">
            <span className="block text-xs text-gray-600">{t(kind === 'date' ? 'projectSearch.filters.to' : 'projectSearch.filters.max')}</span>
            <input id={`${id}-to`} type={type} step="any" value={safeFilter[toKey] || ''} onChange={(event) => onChange({ ...safeFilter, [toKey]: event.target.value })} className={INPUT_CLASS} />
          </label>
        </div>
      </fieldset>
    );
  }

  return (
    <label htmlFor={id} className="block space-y-1" data-testid={id}>
      <span className={hideLegend ? 'sr-only' : 'block text-sm font-medium text-gray-700'}>{label}</span>
      <input id={id} type="text" value={safeFilter.contains || ''} onChange={(event) => onChange({ contains: event.target.value })} placeholder={t('projectSearch.filters.containsPlaceholder')} className={INPUT_CLASS} />
    </label>
  );
};

export default ColumnFilter;

// src/components/StateDistrictSelect.tsx
import React, { useEffect, useMemo } from 'react';
import { SearchableSelect } from './SearchableSelect';
import {
  INDIAN_STATES,
  DEFAULT_STATE,
  DEFAULT_DISTRICT,
  getDistrictsForState,
} from '../data/indiaLocations';

export interface StateDistrictSelectProps {
  stateValue?: string;
  districtValue?: string;
  onStateChange: (state: string) => void;
  onDistrictChange: (district: string) => void;
  stateLabel?: string;
  districtLabel?: string;
  stateRequired?: boolean;
  districtRequired?: boolean;
  stateError?: string | boolean;
  districtError?: string | boolean;
  disabled?: boolean;
  layout?: 'grid' | 'stacked' | 'contents';
  className?: string;
}

export function StateDistrictSelect({
  stateValue = DEFAULT_STATE,
  districtValue = DEFAULT_DISTRICT,
  onStateChange,
  onDistrictChange,
  stateLabel = 'State',
  districtLabel = 'District',
  stateRequired = false,
  districtRequired = false,
  stateError,
  districtError,
  disabled = false,
  layout = 'grid',
  className = '',
}: StateDistrictSelectProps) {
  // If no state provided or empty, default to Bihar
  const currentState = stateValue || DEFAULT_STATE;

  // Compute districts for the current state
  const districtOptions = useMemo(() => {
    return getDistrictsForState(currentState);
  }, [currentState]);

  const handleStateSelect = (newState: string) => {
    onStateChange(newState);
    // If user selected Bihar and no district was chosen, default to Nalanda
    if (newState.toLowerCase() === 'bihar') {
      if (!districtValue || districtValue.toLowerCase() === 'nawada') {
        onDistrictChange(DEFAULT_DISTRICT);
      }
    } else {
      // If switched to another state and current district is not in that state, reset or pick first
      const newDistricts = getDistrictsForState(newState);
      if (newDistricts.length > 0 && (!districtValue || !newDistricts.some(d => d.toLowerCase() === districtValue.toLowerCase()))) {
        onDistrictChange(newDistricts[0]);
      }
    }
  };

  if (layout === 'contents') {
    return (
      <>
        <SearchableSelect
          label={stateLabel}
          required={stateRequired}
          value={currentState}
          onChange={handleStateSelect}
          options={INDIAN_STATES}
          placeholder="Select State / UT"
          searchPlaceholder="Search Indian State..."
          error={stateError}
          disabled={disabled}
        />
        <SearchableSelect
          label={districtLabel}
          required={districtRequired}
          value={districtValue}
          onChange={onDistrictChange}
          options={districtOptions}
          placeholder={currentState ? `Select district in ${currentState}` : 'Select district'}
          searchPlaceholder={`Search ${currentState || 'district'}...`}
          error={districtError}
          disabled={disabled}
        />
      </>
    );
  }

  return (
    <div
      className={`${
        layout === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-3'
      } ${className}`}
    >
      {/* State Selector */}
      <SearchableSelect
        label={stateLabel}
        required={stateRequired}
        value={currentState}
        onChange={handleStateSelect}
        options={INDIAN_STATES}
        placeholder="Select State / UT"
        searchPlaceholder="Search Indian State..."
        error={stateError}
        disabled={disabled}
      />

      {/* District Selector */}
      <SearchableSelect
        label={districtLabel}
        required={districtRequired}
        value={districtValue}
        onChange={onDistrictChange}
        options={districtOptions}
        placeholder={currentState ? `Select district in ${currentState}` : 'Select district'}
        searchPlaceholder={`Search ${currentState || 'district'}...`}
        error={districtError}
        disabled={disabled}
      />
    </div>
  );
}

/** Human labels for the camelCase / snake_case values stored in the database. */

const LABEL_OVERRIDES: Record<string, string> = {
  itLowVoltage: 'IT & low voltage',
  mechanicalHvac: 'Mechanical & HVAC',
  specializedEquipment: 'Specialized equipment',
  inProgress: 'In progress',
  in_progress: 'In progress',
  onHold: 'On hold',
  workOrderOverdue: 'Work order overdue',
  work_order: 'Work order',
  pm_task: 'PM task',
  first: 'Level 1',
  second: 'Level 2',
  third: 'Level 3',
  '22kWAC': '22 kW AC',
  '60kW.DC': '60 kW DC',
  '20kW.DC': '20 kW DC',
  '180kW.DC': '180 kW DC',
  '160kW.DC': '160 kW DC',
  '160kW': '160 kW',
};

/** "mechanicalHvac" → "Mechanical & HVAC", "in_progress" → "In progress". */
export function humanize(value?: string | null): string {
  if (value == null || value === '') return 'Not set';
  if (LABEL_OVERRIDES[value]) return LABEL_OVERRIDES[value];
  const words = value
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

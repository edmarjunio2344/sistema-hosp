export interface AlertPopupItem {
  key: string;
  source: 'NOTIFICATION' | 'TASK' | 'RNC' | 'OMBUDSMAN' | 'TEST';
  notificationId?: string;
  code?: string;
  title: string;
  body: string;
  stageLabel?: string;
  departmentName?: string | null;
  linkUrl: string;
  createdAt: string;
}

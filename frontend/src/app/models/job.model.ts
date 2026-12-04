export type KnownInspectionType =
  | 'Manufacturing QC'
  | 'Equipment Maintenance'
  | 'Marine Survey'
  | 'Wind Turbine'
  | 'Material Receipt';

export type InspectionType = KnownInspectionType | string;

export type FieldType = 'text' | 'number' | 'date' | 'select' | 'textarea' | 'checkbox' | 'email';

export type FieldSection = 'header' | 'detail';

export interface FieldOption {
  label: string;
  value: any;
}

export interface FieldValidationConfig {
  required?: boolean;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  email?: boolean;
}

export interface FieldConfig {
  name: string;
  label: string;
  type: FieldType | string;
  section?: FieldSection;
  placeholder?: string;
  defaultValue?: any;
  required?: boolean;
  options?: (string | FieldOption)[];
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  validations?: FieldValidationConfig;
  inspectionType?: InspectionType | InspectionType[];
  inspectionTypes?: InspectionType[];
}

export interface ServiceTemplateConfig {
  serviceId: string;
  serviceName: string;
  templateName: string;
  qapFilePath: string;
  minDetailRows?: number;
  headerFields: FieldConfig[];
  detailFields: FieldConfig[];
}

export interface DepartmentConfig {
  departmentId: number;
  departmentName: string;
  departmentCode: string;
  inspectionType: InspectionType;
  services: ServiceTemplateConfig[];
}

export interface DepartmentMetadata {
  departmentId: number;
  departmentName: string;
  departmentCode: string;
  templateName: string;
  qapFilePath: string;
  serviceId?: string;
  serviceName?: string;
}

export interface ParsedAppConfig {
  departments: DepartmentConfig[];
  inspectionTypes: string[];
  fields: FieldConfig[];
  metadata: Record<string, DepartmentMetadata>;
}

export interface JobDetailRecord {
  detailId: string;
  [key: string]: any;
}

export interface JobAttachment {
  attachmentId: string;
  jobNo: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  file?: File;
}

export const INSPECTION_METADATA: Record<string, DepartmentMetadata> = {
  'Manufacturing QC': {
    departmentId: 4,
    departmentName: 'Manufacturing QC',
    departmentCode: 'E',
    templateName: 'Manufacturing_QC_Template_v1',
    qapFilePath: '/qap/templates/manufacturing_qc_qap.pdf'
  },
  'Equipment Maintenance': {
    departmentId: 3,
    departmentName: 'Equipment Maintenance',
    departmentCode: 'H',
    templateName: 'Equipment_Maintenance_Template_v1',
    qapFilePath: '/qap/templates/equipment_maintenance_qap.pdf'
  },
  'Marine Survey': {
    departmentId: 2,
    departmentName: 'Marine Survey',
    departmentCode: 'L',
    templateName: 'Marine_Survey_Template_v1',
    qapFilePath: '/qap/templates/marine_survey_qap.pdf'
  },
  'Wind Turbine': {
    departmentId: 5,
    departmentName: 'Wind Turbine',
    departmentCode: 'W',
    templateName: 'Wind_Turbine_Template_v1',
    qapFilePath: '/qap/templates/wind_turbine_qap.pdf'
  },
  'Material Receipt': {
    departmentId: 6,
    departmentName: 'Material Inspection',
    departmentCode: 'M',
    templateName: 'Material_Receipt_Template_v1',
    qapFilePath: '/qap/templates/material_receipt_qap.pdf'
  }
};

export interface InspectionJob {
  // Standard Job Fields
  jobNo: string;
  jobDescription: string;
  inspectionAgency: string;
  inspectionType: InspectionType;
  inspectionStartDate: string;
  remarks: string;
  inspectionStage: string;
  level: string;

  // Department, Service & Template Metadata
  departmentId?: number | string;
  departmentName?: string;
  departmentCode?: string;
  serviceId?: string;
  serviceName?: string;
  templateName?: string;
  qapFilePath?: string;

  // Structured Header, Detail Records & Job-Level Attachments
  header?: Record<string, any>;
  details?: JobDetailRecord[];
  attachments?: Omit<JobAttachment, 'file'>[];

  // Metadata
  created_at?: string;
  source?: string;
  status?: string;

  [key: string]: any;
}

export interface ApiResponse<T = any> {
  status: string;
  job_no?: string;
  total_jobs?: number;
  data?: T;
  error?: string;
}

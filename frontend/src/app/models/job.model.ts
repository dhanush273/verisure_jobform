export type KnownInspectionType =
  | 'Manufacturing QC'
  | 'Equipment Maintenance'
  | 'Marine Survey'
  | 'Wind Turbine'
  | 'Material Receipt';

export type InspectionType = KnownInspectionType | string;

export type FieldType = 'text' | 'number' | 'date' | 'select' | 'textarea' | 'checkbox' | 'email';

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
  inspectionType?: InspectionType | (InspectionType)[];
  inspectionTypes?: (InspectionType)[];
}

export interface DepartmentMetadata {
  departmentId: number;
  departmentName: string;
  departmentCode: string;
  templateName: string;
  qapFilePath: string;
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
  // Common Fields
  jobNo: string;
  job_no?: string;
  jobDescription: string;
  job_description?: string;
  inspectionAgency: string;
  inspection_agency?: string;
  inspectionType: InspectionType;
  inspection_type?: string;
  inspectionStartDate: string;
  inspection_start_date?: string;
  remarks: string;
  inspectionStage: string;
  inspection_stage?: string;
  level: string;

  // Department & Template Metadata
  departmentId?: number | string;
  department_id?: number | string;
  departmentName?: string;
  department_name?: string;
  departmentCode?: string;
  department_code?: string;
  templateName?: string;
  template_name?: string;
  qapFilePath?: string;
  qap_file_path?: string;

  // Manufacturing QC Fields
  lotNo?: string;
  lot_no?: string;
  partNo?: string;
  part_no?: string;
  partDescription?: string;
  part_description?: string;
  factoryLocation?: string;
  factory_location?: string;

  // Equipment Maintenance Fields
  equipmentName?: string;
  equipment_name?: string;
  serialNo?: string;
  serial_no?: string;
  defectDescription?: string;
  defect_description?: string;
  maintenanceType?: string;
  maintenance_type?: string;

  // Marine Survey Fields
  vesselName?: string;
  vessel_name?: string;
  surveyType?: string;
  survey_type?: string;
  surveyNo?: string;
  survey_no?: string;
  surveyDateEnd?: string;
  survey_date_end?: string;
  surveyLocation?: string;
  survey_location?: string;
  surveyorName?: string;
  surveyor_name?: string;

  // Wind Turbine Fields
  turbineId?: string;
  turbine_id?: string;
  turbineLocation?: string;
  turbine_location?: string;

  // Material Receipt Fields
  supplierName?: string;
  supplier_name?: string;
  purchaseOrder?: string;
  purchase_order?: string;

  // Metadata
  created_at?: string;
  source?: string;
  status?: string;

  // Dynamic Additional Fields
  [key: string]: any;
}

export interface ApiResponse<T = any> {
  status: string;
  job_no?: string;
  total_jobs?: number;
  data?: T;
  error?: string;
}

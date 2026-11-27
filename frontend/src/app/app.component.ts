import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators, ValidatorFn } from '@angular/forms';
import { InspectionJob, InspectionType, FieldConfig, FieldOption, INSPECTION_METADATA, DepartmentMetadata } from './models/job.model';
import { JobService } from './services/job.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy {
  public title = 'VeriSure DigitalQC';
  public jobForm!: FormGroup;
  public inspectionTypes: InspectionType[] = [
    'Manufacturing QC',
    'Equipment Maintenance',
    'Marine Survey',
    'Wind Turbine',
    'Material Receipt'
  ];

  public inspectionStages = ['Stage 1', 'Stage 2', 'Stage 3', 'NA'];
  public inspectionLevels = ['Level 1', 'Level 2', 'Level 3', 'NA'];
  public factoryLocations = ['Banglore', 'Mumbai'];
  public maintenanceTypes = ['Annual Maintenance', 'Repair'];
  public marineSurveyTypes = ['Annual Survey', 'Hull Condition Monitoring'];

  // Dynamic additional fields from config.json
  public additionalFields: FieldConfig[] = [];
  public inspectionMetadata: Record<string, DepartmentMetadata> = { ...INSPECTION_METADATA };

  // State
  public isSubmitting = false;
  public isSuccessModalOpen = false;
  public submittedJobNo = '';

  // Toast
  public toast = {
    show: false,
    message: '',
    icon: '✓'
  };
  private toastTimer: any = null;

  constructor(
    private fb: FormBuilder,
    private jobService: JobService
  ) {}

  ngOnInit(): void {
    this.initForm();
    this.loadAdditionalFields();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
  }

  private initForm(): void {
    this.jobForm = this.fb.group({
      // Common mandatory fields
      jobNo: ['', Validators.required],
      jobDescription: ['', Validators.required],
      inspectionAgency: ['', Validators.required],
      inspectionType: ['Manufacturing QC' as InspectionType, Validators.required],
      inspectionStartDate: ['', Validators.required],
      remarks: ['', Validators.required],
      inspectionStage: ['', Validators.required],
      level: ['', Validators.required]
    });

    this.jobForm.get('inspectionType')?.valueChanges.subscribe(type => {
      this.handleTypeChange(type);
    });
  }

  /**
   * Load dynamic additional field configurations and dynamic inspection types from config.json
   */
  private loadAdditionalFields(): void {
    this.jobService.getAppConfig().subscribe({
      next: (config) => {
        if (config.inspectionTypes && config.inspectionTypes.length > 0) {
          this.inspectionTypes = config.inspectionTypes;
        }
        if (config.metadata) {
          this.inspectionMetadata = config.metadata;
        }
        this.additionalFields = config.fields || [];
        this.registerAdditionalControls();
      },
      error: (err) => {
        console.error('Error fetching dynamic app config', err);
      }
    });
  }

  /**
   * Dynamically register form controls and validators for additional fields
   */
  private registerAdditionalControls(): void {
    if (!this.jobForm || !this.additionalFields.length) return;

    this.additionalFields.forEach(field => {
      if (!this.jobForm.contains(field.name)) {
        const initialValue = field.defaultValue !== undefined
          ? field.defaultValue
          : (field.type === 'checkbox' ? false : '');
        const validators = this.buildValidators(field);
        this.jobForm.addControl(field.name, this.fb.control(initialValue, validators));
      }
    });

    this.updateAdditionalFieldVisibility(this.currentInspectionType);
  }

  /**
   * Build validator functions based on field configuration
   */
  private buildValidators(field: FieldConfig): ValidatorFn[] {
    const validators: ValidatorFn[] = [];
    const v = field.validations || {};

    const isRequired = field.required ?? v.required;
    if (isRequired) {
      if (field.type === 'checkbox') {
        validators.push(Validators.requiredTrue);
      } else {
        validators.push(Validators.required);
      }
    }

    if (field.type === 'email' || v.email) {
      validators.push(Validators.email);
    }

    const min = field.min ?? v.min;
    if (min !== undefined && field.type === 'number') {
      validators.push(Validators.min(min));
    }

    const max = field.max ?? v.max;
    if (max !== undefined && field.type === 'number') {
      validators.push(Validators.max(max));
    }

    const minLength = field.minLength ?? v.minLength;
    if (minLength !== undefined) {
      validators.push(Validators.minLength(minLength));
    }

    const maxLength = field.maxLength ?? v.maxLength;
    if (maxLength !== undefined) {
      validators.push(Validators.maxLength(maxLength));
    }

    const pattern = field.pattern ?? v.pattern;
    if (pattern) {
      validators.push(Validators.pattern(pattern));
    }

    return validators;
  }

  get currentInspectionType(): InspectionType {
    return this.jobForm.get('inspectionType')?.value || 'Manufacturing QC';
  }

  private handleTypeChange(type: InspectionType): void {
    this.updateAdditionalFieldVisibility(type);
  }

  /**
   * Enable/disable additional field controls based on selected inspection type
   */
  public updateAdditionalFieldVisibility(type: InspectionType): void {
    this.additionalFields.forEach(field => {
      const control = this.jobForm.get(field.name);
      if (!control) return;

      const isVisible = this.isFieldVisibleForType(field, type);
      if (isVisible) {
        if (control.disabled) {
          control.enable({ emitEvent: false });
        }
      } else {
        if (control.enabled) {
          control.disable({ emitEvent: false });
        }
      }
    });
  }

  public isFieldVisibleForType(field: FieldConfig, type?: InspectionType): boolean {
    const current = type || this.currentInspectionType;
    if (!field.inspectionType && !field.inspectionTypes) {
      return true;
    }
    if (field.inspectionType) {
      const types = Array.isArray(field.inspectionType) ? field.inspectionType : [field.inspectionType];
      if (types.includes('all') || types.includes(current)) {
        return true;
      }
    }
    if (field.inspectionTypes) {
      if (field.inspectionTypes.includes('all') || field.inspectionTypes.includes(current)) {
        return true;
      }
    }
    return false;
  }

  get visibleAdditionalFields(): FieldConfig[] {
    return this.additionalFields.filter(f => this.isFieldVisibleForType(f));
  }

  public getOptions(field: FieldConfig): FieldOption[] {
    if (!field.options || !Array.isArray(field.options)) {
      return [];
    }
    return field.options.map(opt => {
      if (typeof opt === 'string') {
        return { label: opt, value: opt };
      }
      return opt;
    });
  }

  public isFieldRequired(field: FieldConfig): boolean {
    return !!(field.required || field.validations?.required);
  }

  public isFieldInvalid(fieldName: string): boolean {
    const control = this.jobForm.get(fieldName);
    return !!(control && control.invalid && (control.touched || control.dirty));
  }

  public getErrorMessage(field: FieldConfig): string {
    const control = this.jobForm.get(field.name);
    if (!control || !control.errors) return '';

    if (control.errors['required']) {
      return `${field.label} is required`;
    }
    if (control.errors['requiredTrue']) {
      return `${field.label} must be checked`;
    }
    if (control.errors['min']) {
      return `Minimum value is ${control.errors['min'].min}`;
    }
    if (control.errors['max']) {
      return `Maximum value is ${control.errors['max'].max}`;
    }
    if (control.errors['minlength']) {
      return `Minimum length is ${control.errors['minlength'].requiredLength} characters`;
    }
    if (control.errors['maxlength']) {
      return `Maximum length is ${control.errors['maxlength'].requiredLength} characters`;
    }
    if (control.errors['pattern']) {
      return `${field.label} format is invalid`;
    }
    if (control.errors['email']) {
      return 'Please enter a valid email address';
    }
    return 'Invalid field value';
  }

  /**
   * Populate form using realistic ERP Simulated Data
   */
  public simulateErpData(): void {
    const currentType = this.currentInspectionType;
    const mock = this.jobService.getErpMockData(currentType);
    const meta = this.inspectionMetadata[currentType] || ({} as any);
    const today = new Date().toISOString().split('T')[0];
    const randNum = Math.floor(1000 + Math.random() * 9000);

    const fallbackMock: Partial<InspectionJob> = {
      jobNo: `ERP-JOB-2026-${randNum}`,
      jobDescription: `Routine Quality Inspection - ${currentType}`,
      inspectionAgency: 'VeriSure In-House QA',
      inspectionType: currentType,
      inspectionStartDate: today,
      remarks: `Simulated inspection audit for ${currentType}. Standard compliance verified.`,
      inspectionStage: 'Stage 1',
      level: 'Level 1',
      departmentId: meta.departmentId,
      departmentName: meta.departmentName,
      templateName: meta.templateName,
      qapFilePath: meta.qapFilePath
    };

    // Also populate simulated values for visible additional fields if empty
    const additionalMock: Record<string, any> = {};
    this.visibleAdditionalFields.forEach(f => {
      const currentVal = this.jobForm.get(f.name)?.value;
      if (currentVal === '' || currentVal === null || currentVal === undefined) {
        if (f.defaultValue !== undefined) {
          additionalMock[f.name] = f.defaultValue;
        } else if (f.type === 'number') {
          additionalMock[f.name] = f.min ?? 10;
        } else if (f.type === 'select' && f.options && f.options.length > 0) {
          const first = f.options[0];
          additionalMock[f.name] = typeof first === 'string' ? first : first.value;
        } else if (f.type === 'checkbox') {
          additionalMock[f.name] = true;
        } else if (f.type === 'date') {
          additionalMock[f.name] = new Date().toISOString().split('T')[0];
        } else if (f.type === 'text') {
          additionalMock[f.name] = f.pattern ? `BDG-${Math.floor(1000 + Math.random() * 9000)}` : `Sample ${f.label}`;
        } else if (f.type === 'textarea') {
          additionalMock[f.name] = `Simulated notes for ${f.label}. Verified according to standard procedure.`;
        }
      }
    });

    this.jobForm.patchValue({ ...fallbackMock, ...mock, ...additionalMock });
    this.showToast(`⚡ Filled simulated ERP data for '${currentType}'!`, '⚡');
  }

  /**
   * Form submission
   */
  public onSubmit(): void {
    if (this.jobForm.invalid) {
      this.jobForm.markAllAsTouched();
      this.showToast('Please fill out all mandatory fields marked with (*)', '⚠️');
      return;
    }

    const val = this.jobForm.value;
    const meta = this.inspectionMetadata[this.currentInspectionType] || ({} as any);
    const payload: InspectionJob = {
      ...val,
      job_no: val.jobNo,
      job_description: val.jobDescription,
      inspection_agency: val.inspectionAgency,
      inspection_type: val.inspectionType,
      inspection_start_date: val.inspectionStartDate,
      inspection_stage: val.inspectionStage,
      departmentId: meta.departmentId,
      department_id: meta.departmentId,
      departmentName: meta.departmentName,
      department_name: meta.departmentName,
      departmentCode: meta.departmentCode,
      templateName: meta.templateName,
      template_name: meta.templateName,
      qapFilePath: meta.qapFilePath,
      qap_file_path: meta.qapFilePath,
      created_at: new Date().toISOString(),
      source: 'VERISURE_ANGULAR17_FORM',
      status: 'COMPLETED'
    };

    console.log('Submitted Job Payload:', payload);

    this.isSubmitting = true;
    this.jobService.saveJob(payload).subscribe({
      next: (res) => {
        this.isSubmitting = false;
        this.submittedJobNo = payload.jobNo;
        this.isSuccessModalOpen = true;
        this.showToast(`✓ Job '${payload.jobNo}' Submitted Successfully!`, '✓');
      },
      error: (err) => {
        this.isSubmitting = false;
        console.error('Save job error', err);
        this.showToast('Job saved locally', 'ℹ️');
      }
    });
  }

  public closeSuccessModal(): void {
    this.isSuccessModalOpen = false;
  }

  public showToast(msg: string, icon: string = '✓'): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toast = {
      show: true,
      message: msg,
      icon
    };
    this.toastTimer = setTimeout(() => {
      this.toast.show = false;
    }, 3500);
  }
}

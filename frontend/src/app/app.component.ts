import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators, ValidatorFn } from '@angular/forms';
import {
  InspectionJob,
  InspectionType,
  FieldConfig,
  FieldOption,
  INSPECTION_METADATA,
  DepartmentMetadata,
  DepartmentConfig,
  ServiceTemplateConfig,
  JobAttachment,
  JobDetailRecord
} from './models/job.model';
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

  // Master config state (from config.json)
  public departments: DepartmentConfig[] = [];
  public availableServices: ServiceTemplateConfig[] = [];
  public currentDepartment: DepartmentConfig | null = null;
  public currentService: ServiceTemplateConfig | null = null;
  public inspectionTypes: InspectionType[] = [
    'Manufacturing QC',
    'Equipment Maintenance',
    'Marine Survey',
    'Wind Turbine',
    'Material Receipt'
  ];

  public inspectionStages = ['Stage 1', 'Stage 2', 'Stage 3', 'NA'];
  public inspectionLevels = ['Level 1', 'Level 2', 'Level 3', 'NA'];

  public additionalFields: FieldConfig[] = [];
  public inspectionMetadata: Record<string, DepartmentMetadata> = { ...INSPECTION_METADATA };

  // Job-level attachments bound to Job ID
  public jobAttachments: JobAttachment[] = [];

  // UI state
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
    this.loadAppConfig();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
  }

  private initForm(): void {
    this.jobForm = this.fb.group({
      // Standard Job Information
      jobNo: ['', Validators.required],
      jobDescription: ['', Validators.required],
      inspectionAgency: ['', Validators.required],
      inspectionType: ['Manufacturing QC' as InspectionType, Validators.required],
      serviceId: [''],
      inspectionStartDate: ['', Validators.required],
      remarks: ['', Validators.required],
      inspectionStage: ['', Validators.required],
      level: ['', Validators.required],

      // Job Details: Header & Detail Records
      headerDetails: this.fb.group({}),
      detailRecords: this.fb.array([])
    });

    this.jobForm.get('inspectionType')?.valueChanges.subscribe(type => {
      this.onDepartmentChange(type);
    });

    this.jobForm.get('serviceId')?.valueChanges.subscribe(serviceId => {
      this.onServiceChange(serviceId);
    });
  }

  private loadAppConfig(): void {
    this.jobService.getAppConfig().subscribe({
      next: (config) => {
        if (config.inspectionTypes && config.inspectionTypes.length > 0) {
          this.inspectionTypes = config.inspectionTypes;
        }
        if (config.metadata) {
          this.inspectionMetadata = config.metadata;
        }
        this.departments = config.departments || [];
        this.additionalFields = config.fields || [];

        const initialType = this.inspectionTypes.includes(this.currentInspectionType)
          ? this.currentInspectionType
          : this.inspectionTypes[0];

        if (initialType && initialType !== this.currentInspectionType) {
          this.jobForm.get('inspectionType')?.setValue(initialType, { emitEvent: false });
        }

        this.onDepartmentChange(initialType);
      },
      error: (err) => {
        console.error('Error fetching dynamic app config', err);
      }
    });
  }

  public get headerDetailsGroup(): FormGroup {
    return this.jobForm.get('headerDetails') as FormGroup;
  }

  public get detailRecords(): FormArray {
    return this.jobForm.get('detailRecords') as FormArray;
  }

  public get detailRecordGroups(): FormGroup[] {
    return this.detailRecords.controls as FormGroup[];
  }

  get currentInspectionType(): InspectionType {
    return this.jobForm.get('inspectionType')?.value || 'Manufacturing QC';
  }

  get currentHeaderFields(): FieldConfig[] {
    if (this.currentService) {
      return this.currentService.headerFields || [];
    }
    return this.additionalFields.filter(
      f => f.section !== 'detail' && this.isFieldVisibleForType(f)
    );
  }

  get currentDetailFields(): FieldConfig[] {
    if (this.currentService) {
      return this.currentService.detailFields || [];
    }
    return this.additionalFields.filter(
      f => f.section === 'detail' && this.isFieldVisibleForType(f)
    );
  }

  get supportsDetailRecords(): boolean {
    return this.currentDetailFields.length > 0;
  }

  private onDepartmentChange(type: InspectionType): void {
    const dept = this.departments.find(
      d => d.inspectionType === type || d.departmentName === type
    ) || null;

    this.currentDepartment = dept;
    this.availableServices = dept?.services || [];

    const firstService = this.availableServices[0] || null;
    this.jobForm.get('serviceId')?.setValue(firstService?.serviceId || '', { emitEvent: false });
    this.applyServiceTemplate(firstService);
  }

  private onServiceChange(serviceId: string): void {
    const svc = this.availableServices.find(s => s.serviceId === serviceId) || this.availableServices[0] || null;
    this.applyServiceTemplate(svc);
  }

  private applyServiceTemplate(service: ServiceTemplateConfig | null): void {
    this.currentService = service;
    this.rebuildHeaderControls();
    this.rebuildDetailRows();
  }

  public rebuildHeaderControls(): void {
    const headerGroup = this.fb.group({});
    this.currentHeaderFields.forEach(field => {
      const initialValue = field.defaultValue !== undefined
        ? field.defaultValue
        : (field.type === 'checkbox' ? false : '');
      headerGroup.addControl(field.name, this.fb.control(initialValue, this.buildValidators(field)));
    });
    this.jobForm.setControl('headerDetails', headerGroup);
  }

  private rebuildDetailRows(): void {
    const detailsArray = this.fb.array<FormGroup>([]);
    const minRows = this.currentService?.minDetailRows ?? 0;
    if (this.currentDetailFields.length > 0) {
      for (let i = 0; i < minRows; i++) {
        detailsArray.push(this.createDetailRowGroup());
      }
    }
    this.jobForm.setControl('detailRecords', detailsArray);
  }

  private createDetailRowGroup(initialData?: Record<string, any>): FormGroup {
    const rowGroup = this.fb.group({});
    this.currentDetailFields.forEach(field => {
      const rawVal = initialData && initialData[field.name] !== undefined
        ? initialData[field.name]
        : (field.defaultValue !== undefined
          ? field.defaultValue
          : (field.type === 'checkbox' ? false : ''));
      rowGroup.addControl(field.name, this.fb.control(rawVal, this.buildValidators(field)));
    });
    return rowGroup;
  }

  public addDetailRecord(initialData?: Record<string, any>): void {
    if (!this.supportsDetailRecords) return;
    this.detailRecords.push(this.createDetailRowGroup(initialData));
  }

  public removeDetailRecord(index: number): void {
    const minRows = this.currentService?.minDetailRows ?? 0;
    if (this.detailRecords.length <= minRows) {
      this.showToast(`At least ${minRows} detail record is required for this template.`, '⚠️');
      return;
    }
    this.detailRecords.removeAt(index);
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

  private buildValidators(field: FieldConfig): ValidatorFn[] {
    const validators: ValidatorFn[] = [];
    const v = field.validations || {};

    const isRequired = field.required ?? v.required;
    if (isRequired) {
      validators.push(field.type === 'checkbox' ? Validators.requiredTrue : Validators.required);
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

  public getOptions(field: FieldConfig): FieldOption[] {
    if (!field.options || !Array.isArray(field.options)) {
      return [];
    }
    return field.options.map(opt => (typeof opt === 'string' ? { label: opt, value: opt } : opt));
  }

  public isFieldRequired(field: FieldConfig): boolean {
    return !!(field.required || field.validations?.required);
  }

  public isHeaderFieldInvalid(fieldName: string): boolean {
    const control = this.headerDetailsGroup.get(fieldName);
    return !!(control && control.invalid && (control.touched || control.dirty));
  }

  public isDetailFieldInvalid(rowIndex: number, fieldName: string): boolean {
    const row = this.detailRecords.at(rowIndex) as FormGroup | undefined;
    const control = row?.get(fieldName);
    return !!(control && control.invalid && (control.touched || control.dirty));
  }

  public getErrorMessage(field: FieldConfig, rowIndex?: number): string {
    const control = rowIndex !== undefined
      ? (this.detailRecords.at(rowIndex) as FormGroup | undefined)?.get(field.name)
      : this.headerDetailsGroup.get(field.name);

    if (!control || !control.errors) return '';
    if (control.errors['required']) return `${field.label} is required`;
    if (control.errors['requiredTrue']) return `${field.label} must be checked`;
    if (control.errors['min']) return `Minimum value is ${control.errors['min'].min}`;
    if (control.errors['max']) return `Maximum value is ${control.errors['max'].max}`;
    if (control.errors['minlength']) return `Minimum length is ${control.errors['minlength'].requiredLength} characters`;
    if (control.errors['maxlength']) return `Maximum length is ${control.errors['maxlength'].requiredLength} characters`;
    if (control.errors['pattern']) return `${field.label} format is invalid`;
    if (control.errors['email']) return 'Please enter a valid email address';
    return 'Invalid field value';
  }

  // Job-Level Attachments
  public onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const jobNo = this.jobForm.get('jobNo')?.value || 'DRAFT';
    Array.from(input.files).forEach((file, idx) => {
      const exists = this.jobAttachments.some(
        a => a.fileName === file.name && a.fileSize === file.size
      );
      if (exists) return;

      this.jobAttachments.push({
        attachmentId: `ATT-${Date.now()}-${this.jobAttachments.length + idx + 1}`,
        jobNo,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileSize: file.size,
        uploadedAt: new Date().toISOString(),
        file
      });
    });

    input.value = '';
  }

  public removeAttachment(index: number): void {
    this.jobAttachments.splice(index, 1);
  }

  public formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  public simulateErpData(): void {
    const currentType = this.currentInspectionType;
    const mock = this.jobService.getErpMockData(currentType);
    const today = new Date().toISOString().split('T')[0];
    const randNum = Math.floor(1000 + Math.random() * 9000);

    this.jobForm.patchValue({
      jobNo: `ERP-JOB-2026-${randNum}`,
      jobDescription: `Routine Quality Inspection - ${currentType}`,
      inspectionAgency: 'VeriSure In-House QA',
      inspectionType: currentType,
      inspectionStartDate: today,
      remarks: `Simulated inspection audit for ${currentType}.`,
      inspectionStage: 'Stage 1',
      level: 'Level 1',
      ...mock.standard
    }, { emitEvent: false });

    const headerPatch: Record<string, any> = { ...mock.header };
    this.currentHeaderFields.forEach(f => {
      if (headerPatch[f.name] === undefined) {
        headerPatch[f.name] = this.generateFallbackFieldValue(f);
      }
    });
    this.headerDetailsGroup.patchValue(headerPatch);

    if (this.supportsDetailRecords) {
      const detailsArray = this.fb.array<FormGroup>([]);
      const mockRows = mock.details && mock.details.length > 0
        ? mock.details
        : (this.currentService?.minDetailRows ? [{}] : []);

      mockRows.forEach((rowObj, idx) => {
        const filled: Record<string, any> = { ...rowObj };
        this.currentDetailFields.forEach(f => {
          if (filled[f.name] === undefined) {
            filled[f.name] = this.generateFallbackFieldValue(f, idx + 1);
          }
        });
        detailsArray.push(this.createDetailRowGroup(filled));
      });
      this.jobForm.setControl('detailRecords', detailsArray);
    }

    this.showToast(`⚡ Filled simulated ERP data for '${currentType}'!`, '⚡');
  }

  private generateFallbackFieldValue(field: FieldConfig, rowIdx: number = 1): any {
    if (field.defaultValue !== undefined) return field.defaultValue;
    if (field.type === 'number') return field.min ?? 10;
    if (field.type === 'select' && field.options && field.options.length > 0) {
      const first = field.options[0];
      return typeof first === 'string' ? first : first.value;
    }
    if (field.type === 'checkbox') return true;
    if (field.type === 'date') return new Date().toISOString().split('T')[0];
    if (field.type === 'textarea') return `Simulated notes for ${field.label}.`;
    return field.pattern ? `BDG-${Math.floor(1000 + Math.random() * 9000)}` : `Sample ${field.label} ${rowIdx}`;
  }

  public buildJobPayload(): InspectionJob {
    const val = this.jobForm.getRawValue();
    const fallbackMeta = this.inspectionMetadata[this.currentInspectionType] || ({} as any);

    const header: Record<string, any> = { ...(val.headerDetails || {}) };
    const rawDetails: Record<string, any>[] = Array.isArray(val.detailRecords) ? val.detailRecords : [];
    const details: JobDetailRecord[] = rawDetails.map((row, idx) => ({
      detailId: `ITEM-${idx + 1}`,
      ...row
    }));

    const attachments = this.jobAttachments.map(({ file, ...meta }) => ({
      ...meta,
      jobNo: val.jobNo
    }));

    return {
      jobNo: val.jobNo,
      jobDescription: val.jobDescription,
      inspectionAgency: val.inspectionAgency,
      inspectionType: val.inspectionType,
      inspectionStartDate: val.inspectionStartDate,
      remarks: val.remarks,
      inspectionStage: val.inspectionStage,
      level: val.level,

      departmentId: this.currentDepartment?.departmentId ?? fallbackMeta.departmentId,
      departmentName: this.currentDepartment?.departmentName ?? fallbackMeta.departmentName,
      departmentCode: this.currentDepartment?.departmentCode ?? fallbackMeta.departmentCode,
      serviceId: this.currentService?.serviceId ?? fallbackMeta.serviceId,
      serviceName: this.currentService?.serviceName ?? fallbackMeta.serviceName,
      templateName: this.currentService?.templateName ?? fallbackMeta.templateName,
      qapFilePath: this.currentService?.qapFilePath ?? fallbackMeta.qapFilePath,

      header,
      details,
      attachments,

      created_at: new Date().toISOString(),
      source: 'VERISURE_ANGULAR17_FORM',
      status: 'COMPLETED'
    };
  }

  public onSubmit(): void {
    if (this.jobForm.invalid) {
      this.jobForm.markAllAsTouched();
      this.showToast('Please fill out all mandatory fields marked with (*)', '⚠️');
      return;
    }

    const payload = this.buildJobPayload();
    console.log('Submitted Job Payload:', payload);

    this.isSubmitting = true;
    this.jobService.saveJob(payload).subscribe({
      next: (res) => {
        if (res?.status === 'saved_locally') {
          this.isSubmitting = false;
          this.showToast(
            `Failed to save on server (${res.error || 'Connection error'}). Saved locally only.`,
            '⚠️'
          );
          return;
        }
        if (this.jobAttachments.length > 0) {
          this.jobService.uploadJobAttachments(payload.jobNo, this.jobAttachments).subscribe({
            next: () => this.handleSaveComplete(payload.jobNo),
            error: () => this.handleSaveComplete(payload.jobNo)
          });
        } else {
          this.handleSaveComplete(payload.jobNo);
        }
      },
      error: (err) => {
        this.isSubmitting = false;
        console.error('Save job error', err);
        this.showToast('Failed to submit job to server.', '⚠️');
      }
    });
  }

  private handleSaveComplete(jobNo: string): void {
    this.isSubmitting = false;
    this.submittedJobNo = jobNo;
    this.isSuccessModalOpen = true;
    this.showToast(`✓ Job '${jobNo}' Submitted Successfully!`, '✓');
  }

  public closeSuccessModal(): void {
    this.isSuccessModalOpen = false;
  }

  public showToast(msg: string, icon: string = '✓'): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toast = { show: true, message: msg, icon };
    this.toastTimer = setTimeout(() => {
      this.toast.show = false;
    }, 3500);
  }
}

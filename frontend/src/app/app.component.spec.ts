import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { AppComponent } from './app.component';
import { JobService } from './services/job.service';
import { of } from 'rxjs';
import { FieldConfig, INSPECTION_METADATA } from './models/job.model';

describe('AppComponent - Dynamic Additional Fields & Inspection Types', () => {
  let component: AppComponent;
  let fixture: ComponentFixture<AppComponent>;
  let jobService: JobService;

  const mockFieldConfigs: FieldConfig[] = [
    {
      name: 'lotNo',
      label: 'Lot No',
      type: 'text',
      inspectionType: 'Manufacturing QC',
      required: true,
      pattern: '^[A-Z0-9-]+$'
    },
    {
      name: 'factoryLocation',
      label: 'Factory Location',
      type: 'select',
      options: ['Banglore', 'Mumbai'],
      defaultValue: 'Banglore',
      inspectionType: 'Manufacturing QC'
    },
    {
      name: 'turbineId',
      label: 'Turbine ID',
      type: 'text',
      inspectionType: 'Wind Turbine'
    },
    {
      name: 'supplierName',
      label: 'Supplier Name',
      type: 'text',
      required: true,
      inspectionType: 'Material Receipt'
    },
    {
      name: 'panelWattage',
      label: 'Panel Wattage (W)',
      type: 'number',
      inspectionType: 'Solar Energy Audit'
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent, HttpClientTestingModule],
      providers: [JobService]
    }).compileComponents();

    jobService = TestBed.inject(JobService);
    spyOn(jobService, 'getAppConfig').and.returnValue(of({
      inspectionTypes: [
        'Manufacturing QC',
        'Equipment Maintenance',
        'Marine Survey',
        'Wind Turbine',
        'Material Receipt',
        'Solar Energy Audit'
      ],
      fields: mockFieldConfigs,
      metadata: { ...INSPECTION_METADATA }
    }));
    spyOn(jobService, 'getFieldConfigs').and.returnValue(of(mockFieldConfigs));

    fixture = TestBed.createComponent(AppComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the app component', () => {
    expect(component).toBeTruthy();
  });

  it('should dynamically add extra inspection types from config.json without code changes', () => {
    expect(component.inspectionTypes).toContain('Solar Energy Audit');
    expect(component.inspectionTypes.length).toBe(6);
  });

  it('should read additional field definitions from config.json and register form controls', () => {
    expect(component.additionalFields.length).toBe(5);
    expect(component.jobForm.contains('lotNo')).toBeTrue();
    expect(component.jobForm.contains('factoryLocation')).toBeTrue();
    expect(component.jobForm.contains('turbineId')).toBeTrue();
    expect(component.jobForm.contains('supplierName')).toBeTrue();
    expect(component.jobForm.contains('panelWattage')).toBeTrue();

    // Check default values
    expect(component.jobForm.get('factoryLocation')?.value).toBe('Banglore');
  });

  it('should dynamically show fields for the selected inspection type', () => {
    // Current type is Manufacturing QC
    expect(component.visibleAdditionalFields.length).toBe(2);
    expect(component.visibleAdditionalFields.map(f => f.name)).toEqual(['lotNo', 'factoryLocation']);

    // Switch to Wind Turbine
    component.jobForm.get('inspectionType')?.setValue('Wind Turbine');
    expect(component.visibleAdditionalFields.length).toBe(1);
    expect(component.visibleAdditionalFields[0].name).toBe('turbineId');

    // Switch to dynamically added Solar Energy Audit
    component.jobForm.get('inspectionType')?.setValue('Solar Energy Audit');
    expect(component.visibleAdditionalFields.length).toBe(1);
    expect(component.visibleAdditionalFields[0].name).toBe('panelWattage');
  });

  it('should enforce validations on dynamic additional fields', () => {
    const lotControl = component.jobForm.get('lotNo');
    expect(lotControl?.valid).toBeFalse();

    // Required validation
    expect(lotControl?.hasError('required')).toBeTrue();

    // Pattern validation
    lotControl?.setValue('invalid lot!');
    expect(lotControl?.hasError('pattern')).toBeTrue();

    lotControl?.setValue('LOT-999');
    expect(lotControl?.valid).toBeTrue();
  });

  it('should capture values entered by the user including department, template, QAP, and additional fields on submit', () => {
    spyOn(jobService, 'saveJob').and.returnValue(of({ status: 'success' }));

    // Populate required common fields
    component.jobForm.patchValue({
      jobNo: 'JOB-TEST-001',
      jobDescription: 'Test Job Description',
      inspectionAgency: 'Test Agency',
      inspectionType: 'Manufacturing QC',
      inspectionStartDate: '2026-11-20',
      remarks: 'All good',
      inspectionStage: 'Stage 1',
      level: 'Level 1',
      lotNo: 'LOT-999',
      factoryLocation: 'Mumbai'
    });

    expect(component.jobForm.valid).toBeTrue();

    component.onSubmit();

    expect(jobService.saveJob).toHaveBeenCalledWith(jasmine.objectContaining({
      jobNo: 'JOB-TEST-001',
      departmentId: 4,
      departmentName: 'Manufacturing QC',
      templateName: 'Manufacturing_QC_Template_v1',
      qapFilePath: '/qap/templates/manufacturing_qc_qap.pdf',
      lotNo: 'LOT-999',
      factoryLocation: 'Mumbai'
    }));
  });

  it('should dynamically include newly added fields without Angular code changes', () => {
    component.additionalFields.push({
      name: 'customQualityScore',
      label: 'Quality Score',
      type: 'number',
      inspectionType: 'Manufacturing QC'
    });
    component.updateAdditionalFieldVisibility('Manufacturing QC');

    expect(component.visibleAdditionalFields.some(f => f.name === 'customQualityScore')).toBeTrue();
  });
});

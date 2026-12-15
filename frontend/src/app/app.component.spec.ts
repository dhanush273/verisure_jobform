import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { AppComponent } from './app.component';
import { JobService } from './services/job.service';
import { of } from 'rxjs';
import { DepartmentConfig, INSPECTION_METADATA, ParsedAppConfig } from './models/job.model';

describe('AppComponent - Department Templates, Header/Detail Records & Job Attachments', () => {
  let component: AppComponent;
  let fixture: ComponentFixture<AppComponent>;
  let jobService: JobService;

  const mockDepartments: DepartmentConfig[] = [
    {
      departmentId: 4,
      departmentName: 'Manufacturing QC',
      departmentCode: 'E',
      inspectionType: 'Manufacturing QC',
      services: [
        {
          serviceId: 'MFG_QC',
          serviceName: 'Manufacturing QC Inspection',
          templateName: 'Manufacturing_QC_Template_v1',
          qapFilePath: '/qap/templates/manufacturing_qc_qap.pdf',
          minDetailRows: 0,
          headerFields: [
            {
              name: 'lotNo',
              label: 'Lot No',
              type: 'text',
              required: true,
              pattern: '^[A-Z0-9-]+$'
            },
            {
              name: 'factoryLocation',
              label: 'Factory Location',
              type: 'select',
              options: ['Banglore', 'Mumbai'],
              defaultValue: 'Banglore'
            }
          ],
          detailFields: []
        }
      ]
    },
    {
      departmentId: 6,
      departmentName: 'Material Inspection',
      departmentCode: 'M',
      inspectionType: 'Material Receipt',
      services: [
        {
          serviceId: 'MAT_PO_RECEIPT',
          serviceName: 'PO Material Receipt Inspection',
          templateName: 'Material_Receipt_Template_v1',
          qapFilePath: '/qap/templates/material_receipt_qap.pdf',
          minDetailRows: 1,
          headerFields: [
            { name: 'poNumber', label: 'PO Number', type: 'text', required: true },
            { name: 'vendorName', label: 'Vendor Name', type: 'text', required: true }
          ],
          detailFields: [
            { name: 'poItemNo', label: 'PO Item Number', type: 'text', required: true },
            { name: 'itemDescription', label: 'Item Description', type: 'text', required: true },
            { name: 'quantity', label: 'Quantity', type: 'number', min: 1, required: true }
          ]
        }
      ]
    }
  ];

  const mockConfig: ParsedAppConfig = {
    departments: mockDepartments,
    inspectionTypes: ['Manufacturing QC', 'Material Receipt'],
    fields: mockDepartments.flatMap(d => d.services[0].headerFields),
    metadata: { ...INSPECTION_METADATA }
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent, HttpClientTestingModule],
      providers: [JobService]
    }).compileComponents();

    jobService = TestBed.inject(JobService);
    spyOn(jobService, 'getAppConfig').and.returnValue(of(mockConfig));
    spyOn(jobService, 'getFieldConfigs').and.returnValue(of(mockConfig.fields));

    fixture = TestBed.createComponent(AppComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the app component', () => {
    expect(component).toBeTruthy();
  });

  it('should load departments and services from config.json', () => {
    expect(component.departments.length).toBe(2);
    expect(component.inspectionTypes).toEqual(['Manufacturing QC', 'Material Receipt']);
  });

  it('should register Header fields dynamically in headerDetails FormGroup', () => {
    expect(component.headerDetailsGroup.contains('lotNo')).toBeTrue();
    expect(component.headerDetailsGroup.contains('factoryLocation')).toBeTrue();
    expect(component.headerDetailsGroup.get('factoryLocation')?.value).toBe('Banglore');
  });

  it('should enforce validations on dynamic Header fields', () => {
    const lotControl = component.headerDetailsGroup.get('lotNo');
    expect(lotControl?.valid).toBeFalse();
    expect(lotControl?.hasError('required')).toBeTrue();

    lotControl?.setValue('invalid lot!');
    expect(lotControl?.hasError('pattern')).toBeTrue();

    lotControl?.setValue('LOT-999');
    expect(lotControl?.valid).toBeTrue();
  });

  it('should switch to Material Receipt and manage multiple Detail line items', () => {
    component.jobForm.get('inspectionType')?.setValue('Material Receipt');

    expect(component.currentService?.serviceId).toBe('MAT_PO_RECEIPT');
    expect(component.detailRecords.length).toBe(1);

    component.addDetailRecord({ poItemNo: '002', itemDescription: 'Monitor', quantity: 10 });
    component.addDetailRecord({ poItemNo: '003', itemDescription: 'Keyboard', quantity: 10 });
    expect(component.detailRecords.length).toBe(3);

    component.removeDetailRecord(2);
    expect(component.detailRecords.length).toBe(2);

    component.removeDetailRecord(1);
    expect(component.detailRecords.length).toBe(1);
    component.removeDetailRecord(0);
    expect(component.detailRecords.length).toBe(1);
  });

  it('should submit structured Header, Detail array, and Job-Level Attachments', () => {
    const saveSpy = spyOn(jobService, 'saveJob').and.returnValue(of({ status: 'success' }));
    const uploadSpy = spyOn(jobService, 'uploadJobAttachments').and.returnValue(of({ status: 'success' }));

    component.jobForm.get('inspectionType')?.setValue('Material Receipt');
    component.jobForm.patchValue({
      jobNo: 'JOB-PO-1001',
      jobDescription: 'Material Receipt PO1001',
      inspectionAgency: 'VeriSure In-House QA',
      inspectionStartDate: '2026-12-04',
      remarks: 'Check all items',
      inspectionStage: 'Stage 1',
      level: 'Level 1'
    });

    component.headerDetailsGroup.patchValue({
      poNumber: 'PO1001',
      vendorName: 'ABC Suppliers'
    });

    component.detailRecords.at(0).patchValue({
      poItemNo: '001',
      itemDescription: 'Laptop',
      quantity: 10
    });
    component.addDetailRecord({ poItemNo: '002', itemDescription: 'Monitor', quantity: 10 });
    component.addDetailRecord({ poItemNo: '003', itemDescription: 'Keyboard', quantity: 10 });

    const mockFile = new File(['spec'], 'motor_spec.pdf', { type: 'application/pdf' });
    component.jobAttachments.push({
      attachmentId: 'ATT-1',
      jobNo: 'JOB-PO-1001',
      fileName: 'motor_spec.pdf',
      mimeType: 'application/pdf',
      fileSize: mockFile.size,
      uploadedAt: new Date().toISOString(),
      file: mockFile
    });

    expect(component.jobForm.valid).toBeTrue();
    component.onSubmit();

    expect(saveSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      jobNo: 'JOB-PO-1001',
      departmentId: 6,
      departmentName: 'Material Inspection',
      serviceId: 'MAT_PO_RECEIPT',
      templateName: 'Material_Receipt_Template_v1',
      header: { poNumber: 'PO1001', vendorName: 'ABC Suppliers' },
      details: [
        { detailId: 'ITEM-1', poItemNo: '001', itemDescription: 'Laptop', quantity: 10 },
        { detailId: 'ITEM-2', poItemNo: '002', itemDescription: 'Monitor', quantity: 10 },
        { detailId: 'ITEM-3', poItemNo: '003', itemDescription: 'Keyboard', quantity: 10 }
      ]
    }));

    expect(uploadSpy).toHaveBeenCalledWith('JOB-PO-1001', jasmine.any(Array));
  });

  it('should not open success modal when backend save falls back to saved_locally', () => {
    spyOn(jobService, 'saveJob').and.returnValue(
      of({ status: 'saved_locally', job_no: 'JOB-FAIL-1', error: 'Connection timed out' })
    );

    component.jobForm.patchValue({
      jobNo: 'JOB-FAIL-1',
      jobDescription: 'Wind Turbine Check',
      inspectionAgency: 'DNV GL',
      inspectionStartDate: '2026-12-15',
      remarks: 'Test failure handling',
      inspectionStage: 'Stage 1',
      level: 'Level 1'
    });
    component.headerDetailsGroup.patchValue({
      lotNo: 'LOT-101',
      factoryLocation: 'Banglore'
    });

    expect(component.jobForm.valid).toBeTrue();
    component.onSubmit();

    expect(component.isSubmitting).toBeFalse();
    expect(component.isSuccessModalOpen).toBeFalse();
    expect(component.toast.show).toBeTrue();
    expect(component.toast.message).toContain('Failed to save on server');
  });
});

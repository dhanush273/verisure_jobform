import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, BehaviorSubject, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import {
  InspectionJob,
  InspectionType,
  ApiResponse,
  FieldConfig,
  INSPECTION_METADATA,
  DepartmentMetadata,
  DepartmentConfig,
  ServiceTemplateConfig,
  ParsedAppConfig,
  JobAttachment
} from '../models/job.model';

@Injectable({
  providedIn: 'root'
})
export class JobService {
  private readonly apiUrl = '/api';
  private readonly storageKey = 'verisure_jobs_json';
  private readonly attachmentsStorageKey = 'verisure_job_attachments_json';
  private jobsSubject = new BehaviorSubject<InspectionJob[]>([]);
  public jobs$ = this.jobsSubject.asObservable();

  constructor(private http: HttpClient) {
    this.loadInitialJobs();
  }

  public loadInitialJobs(): void {
    const localJobs = this.getLocalJobs();
    this.jobsSubject.next(localJobs);

    this.fetchBackendJobs().subscribe(backendJobs => {
      if (backendJobs && backendJobs.length > 0) {
        const jobMap = new Map<string, InspectionJob>();
        [...localJobs, ...backendJobs].forEach(job => {
          if (job.jobNo) {
            jobMap.set(job.jobNo, job);
          }
        });
        const merged = Array.from(jobMap.values());
        this.saveLocalJobs(merged);
        this.jobsSubject.next(merged);
      }
    });
  }

  public getAppConfig(): Observable<ParsedAppConfig> {
    return this.http.get<any>('assets/config.json').pipe(
      map(res => this.parseAppConfig(res)),
      catchError(() =>
        this.http.get<any>('config.json').pipe(
          map(res => this.parseAppConfig(res)),
          catchError(() => of(this.buildFallbackConfig()))
        )
      )
    );
  }

  public getFieldConfigs(): Observable<FieldConfig[]> {
    return this.getAppConfig().pipe(map(cfg => cfg.fields));
  }

  private buildFallbackConfig(): ParsedAppConfig {
    const inspectionTypes = Object.keys(INSPECTION_METADATA);
    const departments: DepartmentConfig[] = inspectionTypes.map(type => {
      const meta = INSPECTION_METADATA[type];
      const safeKey = type.replace(/\s+/g, '_');
      return {
        departmentId: meta.departmentId,
        departmentName: meta.departmentName,
        departmentCode: meta.departmentCode,
        inspectionType: type,
        services: [
          {
            serviceId: safeKey.toUpperCase(),
            serviceName: `${type} Inspection`,
            templateName: meta.templateName,
            qapFilePath: meta.qapFilePath,
            minDetailRows: 0,
            headerFields: [],
            detailFields: []
          }
        ]
      };
    });

    return {
      departments,
      inspectionTypes,
      fields: [],
      metadata: { ...INSPECTION_METADATA }
    };
  }

  private parseAppConfig(res: any): ParsedAppConfig {
    const inspectionTypes: string[] = [];
    const fields: FieldConfig[] = [];
    const metadata: Record<string, DepartmentMetadata> = { ...INSPECTION_METADATA };
    const departments: DepartmentConfig[] = [];

    if (!res || typeof res !== 'object') {
      return this.buildFallbackConfig();
    }

    if (Array.isArray(res.departments)) {
      res.departments.forEach((dept: any, idx: number) => {
        if (!dept || typeof dept !== 'object') return;
        const typeKey = dept.inspectionType || dept.departmentName;
        if (!typeKey) return;

        if (!inspectionTypes.includes(typeKey)) {
          inspectionTypes.push(typeKey);
        }

        const safeKey = typeKey.replace(/\s+/g, '_');
        const services: ServiceTemplateConfig[] = Array.isArray(dept.services)
          ? dept.services.map((svc: any, sIdx: number) => {
              const headerFields: FieldConfig[] = (Array.isArray(svc.headerFields) ? svc.headerFields : []).map((f: any) => ({
                ...f,
                section: 'header' as const,
                inspectionType: f.inspectionType || typeKey
              }));
              const detailFields: FieldConfig[] = (Array.isArray(svc.detailFields) ? svc.detailFields : []).map((f: any) => ({
                ...f,
                section: 'detail' as const,
                inspectionType: f.inspectionType || typeKey
              }));

              if (sIdx === 0) {
                fields.push(...headerFields, ...detailFields);
              }

              return {
                serviceId: svc.serviceId || `${safeKey.toUpperCase()}_${sIdx + 1}`,
                serviceName: svc.serviceName || `${typeKey} Service`,
                templateName: svc.templateName || `${safeKey}_Template_v1`,
                qapFilePath: svc.qapFilePath || `/qap/templates/${safeKey.toLowerCase()}_qap.pdf`,
                minDetailRows: svc.minDetailRows ?? 0,
                headerFields,
                detailFields
              };
            })
          : [];

        const primarySvc = services[0];
        const deptId = dept.departmentId ?? idx + 2;
        const deptName = dept.departmentName || typeKey;
        const deptCode = dept.departmentCode || deptName.charAt(0).toUpperCase();

        metadata[typeKey] = {
          departmentId: deptId,
          departmentName: deptName,
          departmentCode: deptCode,
          serviceId: primarySvc?.serviceId,
          serviceName: primarySvc?.serviceName,
          templateName: primarySvc?.templateName || `${safeKey}_Template_v1`,
          qapFilePath: primarySvc?.qapFilePath || `/qap/templates/${safeKey.toLowerCase()}_qap.pdf`
        };

        departments.push({
          departmentId: deptId,
          departmentName: deptName,
          departmentCode: deptCode,
          inspectionType: typeKey,
          services
        });
      });

      return { departments, inspectionTypes, fields, metadata };
    }

    // Legacy config compatibility
    for (const [key, value] of Object.entries(res)) {
      if (['inspectionTypes', 'common', 'all', 'fields', 'additionalFields'].includes(key)) {
        continue;
      }
      if (!inspectionTypes.includes(key)) {
        inspectionTypes.push(key);
      }
      const safeKey = key.replace(/\s+/g, '_');
      const headerFields: FieldConfig[] = [];
      const detailFields: FieldConfig[] = [];

      if (Array.isArray(value)) {
        value.forEach((field: any) => {
          if (field && typeof field === 'object') {
            const normalized: FieldConfig = {
              ...field,
              section: field.section || 'header',
              inspectionType: field.inspectionType || key
            };
            fields.push(normalized);
            if (normalized.section === 'detail') {
              detailFields.push(normalized);
            } else {
              headerFields.push(normalized);
            }
          }
        });
      }

      const meta = metadata[key] || {
        departmentId: inspectionTypes.length + 1,
        departmentName: key,
        departmentCode: key.charAt(0).toUpperCase(),
        templateName: `${safeKey}_Template_v1`,
        qapFilePath: `/qap/templates/${safeKey.toLowerCase()}_qap.pdf`
      };
      metadata[key] = meta;

      departments.push({
        departmentId: meta.departmentId,
        departmentName: meta.departmentName,
        departmentCode: meta.departmentCode,
        inspectionType: key,
        services: [
          {
            serviceId: safeKey.toUpperCase(),
            serviceName: `${key} Inspection`,
            templateName: meta.templateName,
            qapFilePath: meta.qapFilePath,
            minDetailRows: detailFields.length > 0 ? 1 : 0,
            headerFields,
            detailFields
          }
        ]
      });
    }

    return inspectionTypes.length === 0
      ? this.buildFallbackConfig()
      : { departments, inspectionTypes, fields, metadata };
  }

  public fetchBackendJobs(): Observable<InspectionJob[]> {
    return this.http.get<InspectionJob[]>(`${this.apiUrl}/jobs`).pipe(
      catchError(err => {
        console.error('Backend GET error:', err);
        return of([] as InspectionJob[]);
      })
    );
  }

  public saveJob(job: InspectionJob): Observable<ApiResponse> {
    job.created_at = job.created_at || new Date().toISOString();
    job.source = job.source || 'VERISURE_ANGULAR17_FORM';

    const currentJobs = this.jobsSubject.value;
    const updated = [job, ...currentJobs.filter(j => j.jobNo !== job.jobNo)];

    this.saveLocalJobs(updated);
    this.saveLocalInspection(job);
    this.jobsSubject.next(updated);

    return this.http.post<ApiResponse>(`${this.apiUrl}/jobs`, job).pipe(
      catchError(err => {
        console.error('Backend POST error:', err);
        const errorMsg = err?.error?.detail || err?.error?.error || err?.message || 'Unable to reach server';
        return of({
          status: 'saved_locally',
          job_no: job.jobNo,
          total_jobs: updated.length,
          error: errorMsg
        });
      })
    );
  }

  public uploadJobAttachments(jobNo: string, attachments: JobAttachment[]): Observable<ApiResponse> {
    const cleanMetadata = attachments.map(({ file, ...meta }) => ({
      ...meta,
      jobNo
    }));

    this.saveLocalAttachments(jobNo, cleanMetadata);

    if (!attachments.length) {
      return of({ status: 'no_attachments', job_no: jobNo });
    }

    const formData = new FormData();
    formData.append('job_no', jobNo);
    attachments.forEach(att => {
      if (att.file) {
        formData.append('files', att.file, att.fileName);
      }
    });

    return this.http.post<ApiResponse>(
      `${this.apiUrl}/jobs/${encodeURIComponent(jobNo)}/attachments`,
      formData
    ).pipe(
      catchError(() =>
        of({
          status: 'saved_locally',
          job_no: jobNo,
          data: cleanMetadata
        })
      )
    );
  }

  public getJobAttachments(jobNo: string): Observable<JobAttachment[]> {
    return this.http.get<JobAttachment[]>(
      `${this.apiUrl}/jobs/${encodeURIComponent(jobNo)}/attachments`
    ).pipe(
      catchError(() => of(this.getLocalAttachments(jobNo)))
    );
  }

  public getLocalAttachments(jobNo: string): JobAttachment[] {
    try {
      const raw = localStorage.getItem(this.attachmentsStorageKey);
      const mapObj: Record<string, JobAttachment[]> = raw ? JSON.parse(raw) : {};
      return mapObj[jobNo] || [];
    } catch {
      return [];
    }
  }

  private saveLocalAttachments(jobNo: string, attachments: JobAttachment[]): void {
    try {
      const raw = localStorage.getItem(this.attachmentsStorageKey);
      const mapObj: Record<string, JobAttachment[]> = raw ? JSON.parse(raw) : {};
      mapObj[jobNo] = attachments;
      localStorage.setItem(this.attachmentsStorageKey, JSON.stringify(mapObj, null, 2));
    } catch (e) {
      console.error('Failed to write attachments to localStorage', e);
    }
  }

  public getLocalJobs(): InspectionJob[] {
    try {
      const stored = localStorage.getItem(this.storageKey);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }

  private saveLocalJobs(jobs: InspectionJob[]): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(jobs, null, 2));
    } catch (e) {
      console.error('Failed to write to localStorage', e);
    }
  }

  public saveLocalInspection(inspection: InspectionJob): void {
    try {
      localStorage.setItem('verisure_inspection_json', JSON.stringify(inspection, null, 2));
    } catch (e) {
      console.error('Failed to write inspection to localStorage', e);
    }
  }

  public getLocalInspection(): InspectionJob | null {
    try {
      const stored = localStorage.getItem('verisure_inspection_json');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  }

  public getErpMockData(type: InspectionType): {
    standard: Partial<InspectionJob>;
    header: Record<string, any>;
    details: Record<string, any>[];
  } {
    const today = new Date().toISOString().split('T')[0];
    const futureDate = new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0];
    const randNum = Math.floor(1000 + Math.random() * 9000);

    if (type === 'Material Receipt') {
      return {
        standard: {
          jobNo: `ERP-JOB-2026-${randNum}`,
          jobDescription: 'PO1001 Material Receipt Inspection',
          inspectionAgency: "Lloyd's Register",
          inspectionType: 'Material Receipt',
          inspectionStartDate: today,
          remarks: 'Inspect incoming PO items against packing list.',
          inspectionStage: 'Stage 1',
          level: 'Level 1'
        },
        header: {
          poNumber: 'PO1001',
          vendorName: 'ABC Suppliers'
        },
        details: [
          { poItemNo: '001', itemDescription: 'Laptop', quantity: 10 },
          { poItemNo: '002', itemDescription: 'Monitor', quantity: 10 },
          { poItemNo: '003', itemDescription: 'Keyboard', quantity: 10 }
        ]
      };
    }

    if (type === 'Manufacturing QC') {
      return {
        standard: {
          jobNo: `ERP-JOB-2026-${randNum}`,
          jobDescription: 'Automotive Transmission Planetary Gearset Audit',
          inspectionAgency: 'VeriSure In-House QA',
          inspectionType: 'Manufacturing QC',
          inspectionStartDate: today,
          remarks: 'Case hardening depth and flank tooth roughness Ra < 0.4µm.',
          inspectionStage: 'Stage 1',
          level: 'Level 1'
        },
        header: {
          lotNo: 'LOT-GRS-310',
          partNo: 'PN-PG-8104',
          partDescription: 'Heat-Treated Planetary Sun & Ring Gearset',
          factoryLocation: 'Banglore'
        },
        details: []
      };
    }

    if (type === 'Equipment Maintenance') {
      return {
        standard: {
          jobNo: `ERP-JOB-2026-${randNum}`,
          jobDescription: '5-Axis CNC Milling Center Spindle Overhaul',
          inspectionAgency: 'TUV Rheinland',
          inspectionType: 'Equipment Maintenance',
          inspectionStartDate: today,
          remarks: 'Harmonic vibration check on dynamic spindle bearings.',
          inspectionStage: 'Stage 2',
          level: 'Level 2'
        },
        header: {
          equipmentName: 'DMG Mori 5-Axis Mill (MC-04)',
          serialNo: 'SN-DMG-54019-B',
          defectDescription: 'Spindle harmonic vibration exceeding ISO threshold (4.2 mm/s).',
          maintenanceType: 'Repair'
        },
        details: []
      };
    }

    if (type === 'Marine Survey') {
      return {
        standard: {
          jobNo: `ERP-JOB-2026-${randNum}`,
          jobDescription: 'Bulk Carrier Hull Integrity and Bilge Piping Survey',
          inspectionAgency: 'Bureau Veritas',
          inspectionType: 'Marine Survey',
          inspectionStartDate: today,
          remarks: 'Ultrasonic thickness gauge testing on forward ballast plating.',
          inspectionStage: 'Stage 1',
          level: 'Level 1'
        },
        header: {
          vesselName: 'MV Pacific Explorer',
          surveyType: 'Annual Survey',
          surveyNo: `SRV-MAR-2026-0${Math.floor(10 + Math.random() * 89)}`,
          surveyDateEnd: futureDate,
          surveyLocation: 'Port of Rotterdam Drydock Berth 4',
          surveyorName: 'Capt. E. Henderson, CMarEng'
        },
        details: []
      };
    }

    if (type === 'Wind Turbine') {
      return {
        standard: {
          jobNo: `ERP-JOB-2026-${randNum}`,
          jobDescription: 'Offshore Wind Turbine 8MW Nacelle Diagnostic',
          inspectionAgency: 'DNV GL',
          inspectionType: 'Wind Turbine',
          inspectionStartDate: today,
          remarks: 'Borescope inspection of high-speed planetary stage bearings.',
          inspectionStage: 'Stage 2',
          level: 'Level 2'
        },
        header: {
          turbineId: `WTG-OFF-B${Math.floor(10 + Math.random() * 20)}-3`,
          turbineLocation: 'North Sea Array Sector 3 (Lat 54.21N, Long 6.44E)'
        },
        details: []
      };
    }

    return {
      standard: {
        jobNo: `ERP-JOB-2026-${randNum}`,
        jobDescription: `Routine Quality Inspection - ${type}`,
        inspectionAgency: 'VeriSure In-House QA',
        inspectionType: type,
        inspectionStartDate: today,
        remarks: `Simulated inspection audit for ${type}.`,
        inspectionStage: 'Stage 1',
        level: 'Level 1'
      },
      header: {},
      details: []
    };
  }
}

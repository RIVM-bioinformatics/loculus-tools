import { SubscribableAbstract } from '@gen-epix/ui-core/classes/abstracts/SubscribableAbstract';
import { WindowService } from '@gen-epix/ui-core/classes/services/WindowService';
import {
  inject,
  singleton,
} from 'tsyringe';
import { Subject } from '@gen-epix/ui-core/classes/Subject';

import type { UrlParams } from '../../../models/url.models';
import { UrlUtil } from '../../../utils/UrlUtil';

type UrlParamsWithAuth = Required<Pick<UrlParams, 'authClientId' | 'authEndpoint' | 'authRealm'>> & UrlParams;
type UrlParamsWithReturn = Required<Pick<UrlParams, 'organism' | 'returnUrl'>> & UrlParams;
type UrlParamsWithSubmission = Required<Pick<UrlParams, 'returnUrl' | 'targetOrganism'>> & UrlParams;

const parseTargetOrganisms = (urlParams: URLSearchParams): string[] => {
  const rawValues = [
    ...urlParams.getAll('target-organisms'),
    ...urlParams.getAll('target-organism'),
  ];
  const parsedValues = rawValues.flatMap((rawValue) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      return [];
    }
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.filter((value): value is string => typeof value === 'string');
        }
      } catch {
        // Fall through to comma-separated parsing.
      }
    }
    return trimmed.replace(/^\[/, '').replace(/\]$/, '').split(',');
  })
    .map((value) => value.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);

  return Array.from(new Set(parsedValues));
};

@singleton()
export class UrlService extends SubscribableAbstract<UrlParams> {
  private readonly windowService: WindowService;

  public constructor(
    @inject(WindowService) windowService: WindowService,
  ) {
    super(new Subject<UrlParams>({}));
    this.windowService = windowService;

    this.windowService.window.addEventListener('hashchange', this.updateParams);
    this.windowService.window.addEventListener('popstate', this.updateParams);
    this.windowService.window.addEventListener('loculus:urlparamschange', this.updateParams);
    this.updateParams();
  }

  public static getParamsFromUrl(url: string): UrlParams {
    const urlObject = new URL(url);
    const urlParams = new URLSearchParams(urlObject.search);
    const apiUrlFromUrl = urlParams.get('api-url');
    const authEndpointFromUrl = urlParams.get('auth-endpoint');
    const rawFastaUrls = urlParams.getAll('input-fasta');
    const inputMetadataUrlFromUrl = urlParams.get('input-metadata');
    const inputReferenceUrlFromUrl = urlParams.get('input-reference');
    const returnUrlFromUrl = urlParams.get('return-url');
    const targetOrganisms = parseTargetOrganisms(urlParams);

    const apiUrl = apiUrlFromUrl && UrlUtil.isValidResourceUrl(apiUrlFromUrl) ? apiUrlFromUrl : undefined;
    const validFastaUrls = rawFastaUrls
      .map((u) => u.trim())
      .filter((u) => Boolean(u) && UrlUtil.isValidResourceUrl(u));

    const authEndpoint = authEndpointFromUrl && UrlUtil.isValidResourceUrl(authEndpointFromUrl) ? authEndpointFromUrl : undefined;
    const inputFastaUrls: string[] | undefined = validFastaUrls.length > 0 ? validFastaUrls : undefined;
    const inputFastaUrl = inputFastaUrls?.[0];
    const inputMetadataUrl = inputMetadataUrlFromUrl && UrlUtil.isValidResourceUrl(inputMetadataUrlFromUrl) ? inputMetadataUrlFromUrl : undefined;
    const inputReferenceUrl = inputReferenceUrlFromUrl && UrlUtil.isValidResourceUrl(inputReferenceUrlFromUrl) ? inputReferenceUrlFromUrl : undefined;
    const returnUrl = returnUrlFromUrl && UrlUtil.isValidResourceUrl(returnUrlFromUrl) ? returnUrlFromUrl : undefined;

    return {
      apiUrl,
      authClientId: urlParams.get('auth-client-id') ?? undefined,
      authEndpoint,
      authRealm: urlParams.get('auth-realm') ?? undefined,
      inputFastaUrl,
      inputFastaUrls,
      inputMetadataUrl,
      inputReferenceUrl,
      organism: urlParams.get('organism') ?? undefined,
      returnUrl,
      sourceOrganism: urlParams.get('source-organism') ?? undefined,
      targetOrganism: urlParams.get('target-organism') ?? undefined,
      targetOrganisms: targetOrganisms.length > 0 ? targetOrganisms : undefined,
    };
  }

  public hasAuthParams(): this is { data: UrlParamsWithAuth } & this {
    return this.data.authClientId !== undefined &&
      this.data.authEndpoint !== undefined &&
      this.data.authRealm !== undefined;
  }

  public hasReturnParams(): this is { data: UrlParamsWithReturn } & this {
    return this.data.returnUrl !== undefined &&
      this.data.organism !== undefined;
  }

  public hasSubmissionParams(): this is { data: UrlParamsWithSubmission } & this {
    const targetOrganism = this.data.targetOrganism;
    return this.data.returnUrl !== undefined &&
      targetOrganism !== undefined &&
      targetOrganism.trim().length > 0;
  }

  private readonly updateParams = (): void => {
    const url = this.windowService.document?.location?.href ??
      this.windowService.window.location.href;
    this.next(UrlService.getParamsFromUrl(url));
  };
}

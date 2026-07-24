import UIComponent from 'sap/ui/core/UIComponent';
import { bootstrapDashboard } from './app.js';

/**
 * @namespace id.apnv.app.orbitui
 */
export default class Component extends UIComponent {
  public static metadata = {
    manifest: 'json',
  };

  private appControl: any = null;

  public init(): void {
    super.init();
    if (this.appControl) {
      bootstrapDashboard(this.appControl);
    }
  }

  public createContent(): any {
    this.appControl = new sap.m.App('app');
    return this.appControl;
  }
}

#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <ReactCodegen/AppSpecs/AppSpecs.h>

// meditation_blossom-Swift.h에 SceneDelegate(부모: RCTDefaultReactNativeFactoryDelegate)가 노출되므로 먼저 선언을 가져온다([#342])
#import <React_RCTAppDelegate/RCTDefaultReactNativeFactoryDelegate.h>
#import "meditation_blossom-Swift.h"

NS_ASSUME_NONNULL_BEGIN

@interface WidgetUpdateModule : NativeWidgetUpdateModuleSpecBase <NativeWidgetUpdateModuleSpec>
@end

@implementation WidgetUpdateModule {
  WidgetUpdateModuleImpl *_impl;
}

RCT_EXPORT_MODULE(WidgetUpdateModule)

- (instancetype)init
{
  if (self = [super init]) {
    _impl = [WidgetUpdateModuleImpl new];
  }
  return self;
}

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeWidgetUpdateModuleSpecJSI>(params);
}

- (void)onSermonUpdated:(NSString *)sermonData
                 resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject
{
  [_impl onSermonUpdated:sermonData resolver:resolve rejecter:reject];
}

- (void)onQtUpdated:(NSString *)qtData
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject
{
  [_impl onQtUpdated:qtData resolver:resolve rejecter:reject];
}

- (void)onWidgetDesignUpdated:(NSString *)designData
                       resolve:(RCTPromiseResolveBlock)resolve
                        reject:(RCTPromiseRejectBlock)reject
{
  [_impl onWidgetDesignUpdated:designData resolver:resolve rejecter:reject];
}

- (void)onQtWidgetDesignUpdated:(NSString *)designData
                         resolve:(RCTPromiseResolveBlock)resolve
                          reject:(RCTPromiseRejectBlock)reject
{
  [_impl onQtWidgetDesignUpdated:designData resolver:resolve rejecter:reject];
}

- (void)persistPickedImage:(NSString *)sourceUri
                    resolve:(RCTPromiseResolveBlock)resolve
                     reject:(RCTPromiseRejectBlock)reject
{
  [_impl persistPickedImage:sourceUri resolver:resolve rejecter:reject];
}

- (void)deletePersistedImage:(NSString *)path
                      resolve:(RCTPromiseResolveBlock)resolve
                       reject:(RCTPromiseRejectBlock)reject
{
  [_impl deletePersistedImage:path resolver:resolve rejecter:reject];
}

- (void)resolveBibleReferences:(NSString *)jsonString
                        resolve:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject
{
  [_impl resolveBibleReferences:jsonString resolver:resolve rejecter:reject];
}

- (void)onClear:(RCTPromiseResolveBlock)resolve
         reject:(RCTPromiseRejectBlock)reject
{
  [_impl onClear:resolve rejecter:reject];
}

- (void)getAppGroupData:(NSString *)key
                 resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject
{
  [_impl getAppGroupData:key resolver:resolve rejecter:reject];
}

- (void)removeAppGroupData:(NSString *)key
                    resolve:(RCTPromiseResolveBlock)resolve
                     reject:(RCTPromiseRejectBlock)reject
{
  [_impl removeAppGroupData:key resolver:resolve rejecter:reject];
}

- (void)setWorshipSetting:(NSString *)worshipSetting
                   resolve:(RCTPromiseResolveBlock)resolve
                    reject:(RCTPromiseRejectBlock)reject
{
  [_impl setWorshipSetting:worshipSetting resolver:resolve rejecter:reject];
}

- (void)setYoutubeLinkEnabled:(BOOL)enabled
                       resolve:(RCTPromiseResolveBlock)resolve
                        reject:(RCTPromiseRejectBlock)reject
{
  [_impl setYoutubeLinkEnabled:enabled resolver:resolve rejecter:reject];
}

- (void)getYoutubeLinkEnabled:(RCTPromiseResolveBlock)resolve
                        reject:(RCTPromiseRejectBlock)reject
{
  [_impl getYoutubeLinkEnabled:resolve rejecter:reject];
}

// [ISSUE-356] 위젯 설치 안내
- (void)isWidgetPinSupported:(RCTPromiseResolveBlock)resolve
                      reject:(RCTPromiseRejectBlock)reject
{
  [_impl isWidgetPinSupported:resolve rejecter:reject];
}

- (void)requestPinWidget:(NSString *)widgetType
                 resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject
{
  [_impl requestPinWidget:widgetType resolver:resolve rejecter:reject];
}

- (void)getInstalledWidgetTypes:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject
{
  [_impl getInstalledWidgetTypes:resolve rejecter:reject];
}

- (void)reportWidgetDiagnostics:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject
{
  // [ISSUE-334] Android 전용 진단. iOS는 미지원으로 false를 반환한다.
  resolve(@NO);
}

@end

NS_ASSUME_NONNULL_END

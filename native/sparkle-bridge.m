// Sparkle for the Electron main process. This Node-API addon starts Sparkle's standard updater and
// gives the app menu and Preferences the few things they need. Sparkle reads the appcast address and
// the key that signs updates from the app's Info.plist (SUFeedURL and SUPublicEDKey), and asks on the
// second launch whether to check automatically.
//
// scripts/build-app.sh compiles it into Contents/Frameworks/SparkleBridge.node, next to
// Sparkle.framework. The main process calls it on the main thread, where Electron runs AppKit.
#import <Foundation/Foundation.h>
#import <Sparkle/Sparkle.h>
#define NAPI_VERSION 8
#include <node_api.h>

static SPUStandardUpdaterController *controller;

static SPUStandardUpdaterController *Controller(void) {
    if (!controller) {
        controller = [[SPUStandardUpdaterController alloc] initWithStartingUpdater:YES updaterDelegate:nil userDriverDelegate:nil];
    }
    return controller;
}

static napi_value JSBoolean(napi_env env, bool value) {
    napi_value result = NULL;
    napi_get_boolean(env, value, &result);
    return result;
}

static napi_value Start(napi_env env, napi_callback_info info) {
    Controller();
    return NULL;
}

// While a check is under way, Sparkle brings its window forward instead of starting another.
static napi_value CheckForUpdates(napi_env env, napi_callback_info info) {
    [Controller() checkForUpdates:nil];
    return NULL;
}

static napi_value AutomaticallyChecks(napi_env env, napi_callback_info info) {
    return JSBoolean(env, Controller().updater.automaticallyChecksForUpdates);
}

// Sparkle keeps the choice in the app's user defaults.
static napi_value SetAutomaticallyChecks(napi_env env, napi_callback_info info) {
    size_t count = 1;
    napi_value arguments[1];
    bool value = false;
    if (napi_get_cb_info(env, info, &count, arguments, NULL, NULL) != napi_ok || count < 1 ||
        napi_get_value_bool(env, arguments[0], &value) != napi_ok) {
        napi_throw_type_error(env, NULL, "Expected true or false.");
        return NULL;
    }
    Controller().updater.automaticallyChecksForUpdates = value;
    return NULL;
}

NAPI_MODULE_INIT() {
    napi_property_descriptor properties[] = {
        { "start", NULL, Start, NULL, NULL, NULL, napi_default, NULL },
        { "checkForUpdates", NULL, CheckForUpdates, NULL, NULL, NULL, napi_default, NULL },
        { "automaticallyChecks", NULL, AutomaticallyChecks, NULL, NULL, NULL, napi_default, NULL },
        { "setAutomaticallyChecks", NULL, SetAutomaticallyChecks, NULL, NULL, NULL, napi_default, NULL },
    };
    napi_define_properties(env, exports, sizeof properties / sizeof properties[0], properties);
    return exports;
}

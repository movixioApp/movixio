Lampa.Lang.add({
  pirate_store: {
    ru: 'Плагины',
    en: 'Plugins',
    uk: 'Додатки',
    zh: '插件'
  }
});

function addStore() {
  if (Lampa.Settings.main && !Lampa.Settings.main().render().find('[data-component="pirate_store"]').length) {
    var field = $(Lampa.Lang.translate("<div class=\"settings-folder selector\" data-component=\"pirate_store\" data-static=\"true\">\n\t\t\t<div class=\"settings-folder__icon\">\n\t\t\t\t<svg width=\"512\" height=\"512\" viewBox=\"2 2 20 20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"3.5\"/><path d=\"M12 8.5v7M8.5 12h7\"/></svg>\n\t\t\t</div>\n\t\t\t<div class=\"settings-folder__name\">"+Lampa.Lang.translate('pirate_store')+"</div>\n\t\t</div>"));
    Lampa.Settings.main().render().find('[data-component="more"]').after(field);
    Lampa.Settings.main().update();
  }
}
Lampa.Settings.listener.follow('open', function(e) {
  if (e.name == 'main') {
    e.body.find('[data-component="pirate_store"]').on('hover:enter', function() {
      Lampa.Extensions.show({
        store: '{localhost}/extensions',
        with_installed: true
      });
    });
  }
});
if (window.appready) addStore();
else {
  Lampa.Listener.follow('app', function(e) {
    if (e.type == 'ready') addStore();
  });
}

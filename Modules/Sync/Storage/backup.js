(function() {
  'use strict';

  function account(url) {
    url = url + '';
    if (url.indexOf('account_email=') == -1) {
      var email = Lampa.Storage.get('account_email');
      if (email) url = Lampa.Utils.addUrlComponent(url, 'account_email=' + encodeURIComponent(email));
    }
    if (url.indexOf('uid=') == -1) {
      var uid = Lampa.Storage.get('lampac_unic_id', '');
      if (uid) url = Lampa.Utils.addUrlComponent(url, 'uid=' + encodeURIComponent(uid));
    }
    if (url.indexOf('token=') == -1) {
      var token = '{token}';
      if (token != '') url = Lampa.Utils.addUrlComponent(url, 'token={token}');
    }
    return url;
  }


  function goExport() {
    Lampa.Select.show({
      title: Lampa.Lang.translate('sure'),
      nomark: true,
      items: [{
          title: Lampa.Lang.translate('confirm'),
          export: true,
          selected: true
        },
        {
          title: Lampa.Lang.translate('cancel')
        }
      ],
      onSelect: function(a, b) {
        if (a.export) {

          Lampa.Loading.start();

          $.ajax({
            url: account('{localhost}/storage/set?path=backup'),
            type: 'POST',
            data: JSON.stringify(localStorage),
            async: true,
            cache: false,
            contentType: false,
            processData: false,
            success: function(j) {
              Lampa.Loading.stop();

              if (j.success)
                Lampa.Noty.show(Lampa.Lang.translate('account_export_secuses'));
              else 
                Lampa.Noty.show(Lampa.Lang.translate('account_export_fail'));
            },
            error: function(e) {
              Lampa.Loading.stop();

              Lampa.Noty.show(Lampa.Lang.translate('account_export_fail_' + (e.responseJSON.code || 500)));
            }
          });

        }
        Lampa.Controller.toggle('settings_component');
      },
      onBack: function() {
        Lampa.Controller.toggle('settings_component');
      }
    });
  }


  function goImport() {
    var network = new Lampa.Reguest();
    Lampa.Select.show({
      title: Lampa.Lang.translate('sure'),
      nomark: true,
      items: [{
          title: Lampa.Lang.translate('confirm'),
          import: true,
          selected: true
        },
        {
          title: Lampa.Lang.translate('cancel')
        }
      ],
      onSelect: function(a, b) {
        if (a.import) {
          network.silent(account('{localhost}/storage/get?path=backup'), function(json) {
            if (json.data) {
              var data = JSON.parse(json.data);
              var keys = Lampa.Arrays.getKeys(data);
              for (var i in data) {
                localStorage.setItem(i, data[i]);
              }

              Lampa.Noty.show(Lampa.Lang.translate('account_import_secuses') + ' - ' + Lampa.Lang.translate('account_imported') + ' (' + keys.length + ') - ' + Lampa.Lang.translate('account_reload_after'));

              setTimeout(function() {
                window.location.reload();
              }, 5000);
            } else 
              Lampa.Noty.show(Lampa.Lang.translate('nodata'));
          }, function() {
            Lampa.Noty.show(Lampa.Lang.translate('account_import_fail'));
          }, false, {});
        }
        Lampa.Controller.toggle('settings_component');
      },
      onBack: function() {
        Lampa.Controller.toggle('settings_component');
      }
    });
  }


  function startPlugin() {
    window.lampac_backup_plugin = true;

    Lampa.Lang.add({
      lampac_backup: {
        ru: 'Бекап',
        en: 'Backup',
        uk: 'Бекап',
        zh: '备份'
      },
      lampac_backup_export: {
        ru: 'Сохранить на сервер',
        en: 'Save to server',
        uk: 'Зберегти на сервер',
        zh: '保存到服务器'
      },
      lampac_backup_import: {
        ru: 'Восстановить бекап',
        en: 'Restore backup',
        uk: 'Відновити бекап',
        zh: '恢复备份'
      }
    });

    Lampa.SettingsApi.addComponent({
      component: 'backup',
      icon: '<svg width="88" height="83" viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18.5a4 4 0 0 1-.6-8 5.7 5.7 0 0 1 11.1-.6 4.3 4.3 0 0 1-.3 8.6"/><path d="M12 20.5v-7.6M9.2 15.4l2.8-2.8 2.8 2.8"/></svg>',
      name: Lampa.Lang.translate('lampac_backup')
    });

    Lampa.SettingsApi.addParam({
      component: 'backup',
      param: {
        type: 'button'
      },
      field: {
        name: Lampa.Lang.translate('lampac_backup_export'),
      },
      onChange: function(a, b) {
        goExport();
      }
    });

    Lampa.SettingsApi.addParam({
      component: 'backup',
      param: {
        type: 'button'
      },
      field: {
        name: Lampa.Lang.translate('lampac_backup_import'),
      },
      onChange: function() {
        goImport();
      }
    });
  }
  if (!window.lampac_backup_plugin) startPlugin();

})();
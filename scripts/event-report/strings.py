"""Every word on the event report, in English and Vietnamese.

Series names are not translated here: a series shows its webapp title (title_vi on
the Vietnamese page when the app has one), else the pipeline's canonical name.
Category names come from assets/categories.json.

The Vietnamese is a draft for Donald to correct. Keep the diacritics; edit freely.
A key missing from 'vi' falls back to English rather than breaking the build.
"""

STRINGS = {
    'en': {
        'html_lang': 'en',
        'doc_title': 'REALITY in numbers: {total} events since {opened}',
        'meta_description': (
            'REALITY, a café, bar and community space at 86 Mai Thúc Lân, Đà Nẵng, has hosted '
            '{total} events since it opened on {opened}: {last30} in the last 30 days, from '
            '{series} different series and one-offs. Updated every week.'),
        'og_title': 'REALITY in numbers',
        'kicker': 'REALITY in numbers',
        'home_label': 'REALITY home page',
        'lang_label': 'Language',
        'to_dark': 'Switch to dark mode',
        'to_light': 'Switch to light mode',
        'lead': (
            'REALITY is a café, bar and community space at 86 Mai Thúc Lân, Đà Nẵng. '
            'Since it opened on {opened}, it has hosted {total} events: {last30} in the last '
            '30 days, with something on {active_days} of those 30 days. They come from '
            '{series} different series and one-offs, and {running} series are running now.'),
        'lead_every': (
            'REALITY is a café, bar and community space at 86 Mai Thúc Lân, Đà Nẵng. '
            'Since it opened on {opened}, it has hosted {total} events: {last30} in the last '
            '30 days, with something on every one of those days. They come from '
            '{series} different series and one-offs, and {running} series are running now.'),

        # tabs + headlines
        'tabs_label': 'Time period',
        'tab_week': 'This week',
        'tab_month': 'Last 30 days',
        'tab_all': 'All time',
        'unit_week': 'events<br>in the last<br>seven days',
        'unit_month': 'events<br>in the last<br>thirty days',
        'unit_all': 'events since<br>the doors opened',
        'distinct_series_n': '{n} different series',
        'weeks_n': '{n} weeks',
        'vs_prev_week': 'vs the previous 7 days',
        'vs_prev_month': 'vs the previous 30 days',
        'vs_year_week': 'vs the same week last year',
        'vs_year_month': 'vs the same 30 days last year',
        'vs_base_week': 'vs the 12-month weekly average',
        'vs_base_month': 'vs the 12-month average',
        'chip_base': '{n} events',
        'up': 'up',
        'down': 'down',

        # all-time numbers
        'stat_series': 'different series and one-offs',
        'stat_months': 'months open',
        'stat_per_week_all': 'events a week since opening',
        'stat_week90': 'events a week, on average, over the last 90 days',
        'stat_running': 'series running now',
        'stat_repeated': 'series that came back for more than one night',
        'stat_once': 'ran only once',

        # the line
        'growth_title': 'The line',
        'line_note_week': ('Events in each trailing seven days, for every day since opening. A '
                           'week is jumpy by nature: one cancelled night moves it several points, '
                           'so read the shape rather than the last step.'),
        'line_note_month': ('Calendar months are a bad ruler: a 31-day month with five Saturdays '
                            'beats a 28-day one before anything has changed. This counts every '
                            'day’s trailing thirty, so the line moves only when the programme does.'),
        'line_note_all': 'Each point on the line counts the events in the 30 days up to that day.',
        'line_key_window': 'start of this window',
        'growth_read': ('In the 30 days to {d0} there were {n0} events. '
                        'In the 30 days to {d1} there were {n1}.'),
        'line_read_week': 'The latest point: {n} events in the 7 days to {d}.',
        'growth_alt': 'Line chart of events in each trailing {span} days, from {n0} on {d0} to {n1} on {d1}.',

        # the week itself
        'agenda_title': 'The week itself',
        'agenda_note': 'Everything that ran, in order. Series names, not the full calendar titles.',

        # the mix
        'mix_title': 'The mix, against the usual',
        'mix_note': ('An index of 100 means a kind of event took its usual share of the calendar. '
                     'Above 100 it took more, below 100 less. An index in grey rests on fewer than '
                     '{n} events, so one booking moves it.'),
        'mix_col_cat': 'Kind',
        'mix_col_events': 'Events',
        'mix_col_index': 'Index',
        'mix_scale_half': 'half',
        'mix_scale_normal': 'usual',
        'mix_scale_double': 'double',
        'mix_none': 'none',
        'mix_read': '{over} ran at {over_n} against its usual share; {under} at {under_n}.',
        'mix_read_absent': ' Nothing at all in {list}.',

        # new and returning
        'move_title': 'New and returning',
        'move_debut': 'Debuted',
        'move_debut_note': 'First time on the calendar.',
        'move_return': 'Came back',
        'move_return_note': 'Back after 60 days or more away.',
        'move_empty_week': 'Nothing this week.',
        'move_empty_month': 'Nothing in these 30 days.',
        'move_first': 'first night {d} · {runs}',
        'move_away': '{d} days away · {runs} all told',

        # who carried it
        'top_title': 'Who carried it',
        'top_note': 'The series that ran most often in these 30 days.',

        # the regulars
        'regulars_title': 'The regulars',
        'regulars_note': ('{n} series are running now, listed by the day they usually meet. '
                          'Each one links to its page on the webapp, with the next dates.'),
        'since': 'since {d}',
        'times': '{n} times',
        'times_one': 'once',
        'cadence_weekly': 'Weekly',
        'cadence_fortnightly': 'Every two weeks',
        'cadence_monthly': 'Monthly',
        'cadence_occasional': 'Now and then',
        'cadence_rare': 'Now and then',

        # categories
        'cat_title': 'By category',
        'cat_note': ('Every event since opening, by kind: the lifetime total, the month-by-month '
                     'line, how each did in the last 30 days, and the series that ran most.'),
        'mix_share': '{p}% of all events',
        'mix_alt': 'Bar showing each kind of event as a share of all {total}.',
        'cat_last30': 'last 30 days',
        'cat_index': 'index vs usual',
        'cat_distinct': 'different series',
        'cat_once': 'ran only once',

        # grids
        'when_title': 'When things happen',
        'when_note': ('The last 30 days by day of the week and time of day. '
                      'Each square counts the events that started in it.'),
        'when_caption': 'Events in the last 30 days, by day and time of day',
        'grid_title_all': 'The week, as a grid',
        'grid_note_all': 'Every event since opening, placed by day of the week and time of day.',
        'grid_caption_all': 'Every event since opening, by day and time of day',
        'band_Daytime': 'Before noon',
        'band_Afternoon': 'Afternoon',
        'band_Evening': 'Evening',
        'band_Late': 'Late',
        'band_hours_Daytime': '11–12',
        'band_hours_Afternoon': '12–17',
        'band_hours_Evening': '17–21',
        'band_hours_Late': '21+',
        'open_label': 'open',
        'open_title': 'Open slots',
        'open_body': ('Nothing started in these squares in the last 30 days. If you’d like to '
                      'host something, they’re a good place to start.'),
        'open_none': ('Every square had something on in the last 30 days. Most hold more than '
                      'one event, so ask anyway.'),
        'open_cta': 'Propose an event',

        # structure
        'struct_title': 'Underneath the volume',
        'struct_note': ('Volume is the easy number. These three say whether the calendar is getting '
                        'healthier or just bigger. Months with fewer than 20 events are left out.'),
        'churn_title': 'Established and new',
        'churn_note': ('Share of each month from series running six months or more (ink), and from '
                       'series running for the very first time (red).'),
        'churn_legend_debut': 'debuting that month',
        'churn_legend_mid': 'running under six months',
        'churn_legend_vet': 'running six months or more',
        'churn_read': ('{vet}% of {month} came from the long-running programme and {deb}% from '
                       'debuts. The band between is everything running less than six months.'),
        'conc_title': 'Concentration',
        'conc_note': ('Share of each month carried by its ten biggest series. Falling means the '
                      'calendar rests on more shoulders.'),
        'conc_now': 'top ten, {month}',
        'conc_start': 'at the start',
        'conc_distinct': 'different series, {month}',
        'surv_title': 'Do new things stick?',
        'surv_note': ('Of the series debuting in a month, the share still running ninety days later. '
                      'Months too recent to judge, or with fewer than four debuts, are left out.'),
        'surv_avg': 'average',
        'surv_judged': 'debuts judged',
        'surv_kept': 'kept going',
        'trend_alt': '{title}: from {first} in {m0} to {last} in {m1}.',

        # most run
        'most_title': 'Most run, all time',
        'most_note': 'The 25 series that have run most often since opening.',

        # method
        'method_title': 'How this was counted',
        'method_note': ('Everything on REALITY’s calendar in the period: Google Calendar before '
                        '8.6.26, and the webapp’s public events feed since then. Non-events (happy '
                        'hours, closures, cancellations) and stacked duplicates are taken out, and '
                        'title variants of one series count as that series.'),
        'method_period': 'Period covered',
        'method_raw': 'Calendar entries',
        'method_excluded': 'Taken out as non-events',
        'method_dupes': 'Stacked duplicates removed',
        'method_unique': 'Events counted',
        'method_series': 'Different series and one-offs',
        'method_recurring': 'Series that have run three or more times',

        'week_summary': 'Everything from the last seven days ({n} events)',

        # folds (1.12.26): the bar over a long list, and what it says. Plain; Donald edits.
        'per_day': 'Events each day',
        'fold_days': 'Day by day',
        'fold_series': 'All {n} series',
        'n_series': '{n} series',
        'fold_close': 'Close',

        'footer_method': (
            'Counted from REALITY’s own calendar: Google Calendar before 8.6.26, and the '
            'webapp’s public events feed since then. Private parties count in the totals but '
            'aren’t named here.'),
        'footer_updated': 'Updated every week. Figures to {d}.',
        'footer_data': 'The same numbers as data',

        'dataset_name': 'REALITY events, counted',
        'dataset_description': (
            'Weekly counts of the events held at REALITY, 86 Mai Thúc Lân, Đà Nẵng, since it '
            'opened on 26 May 2025: totals, the trailing 30-day count, series running and '
            'events by kind.'),

        'days': {'Monday': 'Monday', 'Tuesday': 'Tuesday', 'Wednesday': 'Wednesday',
                 'Thursday': 'Thursday', 'Friday': 'Friday', 'Saturday': 'Saturday',
                 'Sunday': 'Sunday'},
        'days_short': {'Monday': 'Mon', 'Tuesday': 'Tue', 'Wednesday': 'Wed',
                       'Thursday': 'Thu', 'Friday': 'Fri', 'Saturday': 'Sat', 'Sunday': 'Sun'},
        'months_short': ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                         'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    },

    'vi': {
        'html_lang': 'vi',
        'doc_title': 'REALITY qua những con số: {total} sự kiện kể từ {opened}',
        'meta_description': (
            'REALITY, quán cà phê, quán bar và không gian cộng đồng tại 86 Mai Thúc Lân, '
            'Đà Nẵng, đã tổ chức {total} sự kiện kể từ ngày mở cửa {opened}: {last30} sự kiện '
            'trong 30 ngày qua, thuộc {series} chuỗi và sự kiện một lần khác nhau. '
            'Cập nhật hằng tuần.'),
        'og_title': 'REALITY qua những con số',
        'kicker': 'REALITY qua những con số',
        'home_label': 'Trang chủ REALITY',
        'lang_label': 'Ngôn ngữ',
        'to_dark': 'Chuyển sang giao diện tối',
        'to_light': 'Chuyển sang giao diện sáng',
        'lead': (
            'REALITY là quán cà phê, quán bar và không gian cộng đồng tại 86 Mai Thúc Lân, '
            'Đà Nẵng. Từ ngày mở cửa {opened} đến nay, REALITY đã tổ chức {total} sự kiện: '
            '{last30} sự kiện trong 30 ngày qua, và {active_days} trên 30 ngày đó có sự kiện. '
            'Các sự kiện thuộc {series} chuỗi và sự kiện một lần khác nhau, và hiện có '
            '{running} chuỗi đang diễn ra.'),
        'lead_every': (
            'REALITY là quán cà phê, quán bar và không gian cộng đồng tại 86 Mai Thúc Lân, '
            'Đà Nẵng. Từ ngày mở cửa {opened} đến nay, REALITY đã tổ chức {total} sự kiện: '
            '{last30} sự kiện trong 30 ngày qua, và ngày nào trong 30 ngày đó cũng có sự kiện. '
            'Các sự kiện thuộc {series} chuỗi và sự kiện một lần khác nhau, và hiện có '
            '{running} chuỗi đang diễn ra.'),

        'tabs_label': 'Khoảng thời gian',
        'tab_week': 'Tuần này',
        'tab_month': '30 ngày qua',
        'tab_all': 'Từ đầu đến nay',
        'unit_week': 'sự kiện<br>trong bảy<br>ngày qua',
        'unit_month': 'sự kiện<br>trong ba mươi<br>ngày qua',
        'unit_all': 'sự kiện kể từ<br>ngày mở cửa',
        'distinct_series_n': '{n} chuỗi khác nhau',
        'weeks_n': '{n} tuần',
        'vs_prev_week': 'so với 7 ngày trước đó',
        'vs_prev_month': 'so với 30 ngày trước đó',
        'vs_year_week': 'so với cùng tuần năm ngoái',
        'vs_year_month': 'so với cùng 30 ngày năm ngoái',
        'vs_base_week': 'so với trung bình mỗi tuần trong 12 tháng',
        'vs_base_month': 'so với trung bình 12 tháng',
        'chip_base': '{n} sự kiện',
        'up': 'tăng',
        'down': 'giảm',

        'stat_series': 'chuỗi và sự kiện một lần khác nhau',
        'stat_months': 'tháng hoạt động',
        'stat_per_week_all': 'sự kiện mỗi tuần kể từ ngày mở cửa',
        'stat_week90': 'sự kiện mỗi tuần, trung bình trong 90 ngày qua',
        'stat_running': 'chuỗi đang diễn ra',
        'stat_repeated': 'chuỗi đã quay lại nhiều hơn một lần',
        'stat_once': 'chỉ diễn ra một lần',

        'growth_title': 'Đường biểu diễn',
        'line_note_week': ('Số sự kiện trong bảy ngày gần nhất, tính cho từng ngày kể từ khi mở cửa. '
                           'Một tuần vốn lên xuống thất thường: chỉ một buổi bị huỷ là đường đã lệch '
                           'mấy điểm, nên hãy nhìn hình dạng chứ đừng nhìn bước cuối.'),
        'line_note_month': ('Tháng dương lịch là cái thước tệ: một tháng 31 ngày có năm ngày thứ Bảy '
                            'đã hơn tháng 28 ngày trước khi có gì thay đổi. Ở đây đếm ba mươi ngày '
                            'gần nhất của từng ngày, nên đường chỉ dịch khi chương trình thật sự dịch.'),
        'line_note_all': 'Mỗi điểm trên đường là số sự kiện trong 30 ngày tính đến ngày đó.',
        'line_key_window': 'điểm bắt đầu của khoảng này',
        'growth_read': ('Trong 30 ngày tính đến {d0} có {n0} sự kiện. '
                        'Trong 30 ngày tính đến {d1} có {n1} sự kiện.'),
        'line_read_week': 'Điểm mới nhất: {n} sự kiện trong 7 ngày tính đến {d}.',
        'growth_alt': ('Biểu đồ đường số sự kiện trong mỗi {span} ngày gần nhất, từ {n0} vào {d0} '
                       'đến {n1} vào {d1}.'),

        'agenda_title': 'Tuần này có gì',
        'agenda_note': ('Tất cả những gì đã diễn ra, theo thứ tự. Tên chuỗi sự kiện, không phải '
                        'tiêu đề đầy đủ trên lịch.'),

        'mix_title': 'Tỷ lệ các loại, so với thường lệ',
        'mix_note': ('Chỉ số 100 nghĩa là loại sự kiện đó chiếm đúng phần thường lệ của nó trên lịch. '
                     'Trên 100 là nhiều hơn, dưới 100 là ít hơn. Chỉ số màu xám dựa trên chưa tới '
                     '{n} sự kiện, chỉ một lần đặt lịch là đã đổi.'),
        'mix_col_cat': 'Thể loại',
        'mix_col_events': 'Sự kiện',
        'mix_col_index': 'Chỉ số',
        'mix_scale_half': 'một nửa',
        'mix_scale_normal': 'thường lệ',
        'mix_scale_double': 'gấp đôi',
        'mix_none': 'không có',
        'mix_read': '{over} ở mức {over_n} so với tỷ lệ thường lệ; {under} ở mức {under_n}.',
        'mix_read_absent': ' Không có sự kiện nào thuộc {list}.',

        'move_title': 'Mới và quay lại',
        'move_debut': 'Mới ra mắt',
        'move_debut_note': 'Lần đầu xuất hiện trên lịch.',
        'move_return': 'Quay lại',
        'move_return_note': 'Trở lại sau 60 ngày vắng mặt trở lên.',
        'move_empty_week': 'Tuần này không có.',
        'move_empty_month': 'Không có trong 30 ngày này.',
        'move_first': 'buổi đầu {d} · {runs}',
        'move_away': 'vắng {d} ngày · tổng cộng {runs}',

        'top_title': 'Ai gánh',
        'top_note': 'Những chuỗi diễn ra nhiều nhất trong 30 ngày này.',

        'regulars_title': 'Những chuỗi quen thuộc',
        'regulars_note': ('Hiện có {n} chuỗi đang diễn ra, xếp theo ngày thường gặp. '
                          'Mỗi chuỗi dẫn đến trang riêng trên webapp, có lịch các buổi tới.'),
        'since': 'từ {d}',
        'times': '{n} lần',
        'times_one': '1 lần',
        'cadence_weekly': 'Hằng tuần',
        'cadence_fortnightly': 'Hai tuần một lần',
        'cadence_monthly': 'Hằng tháng',
        'cadence_occasional': 'Thỉnh thoảng',
        'cadence_rare': 'Thỉnh thoảng',

        'cat_title': 'Theo thể loại',
        'cat_note': ('Tất cả sự kiện từ ngày mở cửa, theo thể loại: tổng số, đường theo từng tháng, '
                     'kết quả của mỗi loại trong 30 ngày qua, và những chuỗi diễn ra nhiều nhất.'),
        'mix_share': '{p}% tổng số sự kiện',
        'mix_alt': 'Thanh thể hiện tỷ lệ của từng loại sự kiện trên tổng số {total}.',
        'cat_last30': '30 ngày qua',
        'cat_index': 'chỉ số so với thường lệ',
        'cat_distinct': 'chuỗi khác nhau',
        'cat_once': 'chỉ diễn ra một lần',

        'when_title': 'Khi nào có sự kiện',
        'when_note': ('30 ngày qua, theo ngày trong tuần và giờ trong ngày. '
                      'Mỗi ô là số sự kiện bắt đầu trong khung giờ đó.'),
        'when_caption': 'Sự kiện trong 30 ngày qua, theo ngày và giờ',
        'grid_title_all': 'Cả tuần, dưới dạng lưới',
        'grid_note_all': 'Mọi sự kiện từ ngày mở cửa, xếp theo ngày trong tuần và giờ trong ngày.',
        'grid_caption_all': 'Mọi sự kiện từ ngày mở cửa, theo ngày và giờ',
        'band_Daytime': 'Trước trưa',
        'band_Afternoon': 'Chiều',
        'band_Evening': 'Tối',
        'band_Late': 'Khuya',
        'open_label': 'trống',
        'open_title': 'Khung giờ còn trống',
        'open_body': ('Trong 30 ngày qua, các ô này chưa có sự kiện nào. Nếu bạn muốn tổ chức '
                      'một sự kiện, đây là chỗ tốt để bắt đầu.'),
        'open_none': ('Trong 30 ngày qua, ô nào cũng có sự kiện. Phần lớn các ô vẫn còn chỗ '
                      'cho nhiều hơn một sự kiện, nên bạn cứ hỏi nhé.'),
        'open_cta': 'Đề xuất sự kiện',

        'struct_title': 'Bên dưới con số',
        'struct_note': ('Số lượng là con số dễ thấy. Ba biểu đồ này cho biết lịch đang khoẻ lên hay '
                        'chỉ đang to ra. Những tháng có dưới 20 sự kiện không được tính.'),
        'churn_title': 'Lâu năm và mới',
        'churn_note': ('Tỷ lệ mỗi tháng đến từ các chuỗi đã chạy từ sáu tháng trở lên (mực), và từ '
                       'các chuỗi lần đầu xuất hiện (đỏ).'),
        'churn_legend_debut': 'ra mắt trong tháng đó',
        'churn_legend_mid': 'chạy dưới sáu tháng',
        'churn_legend_vet': 'chạy từ sáu tháng trở lên',
        'churn_read': ('{vet}% của {month} đến từ chương trình đã chạy lâu và {deb}% từ các chuỗi '
                       'mới ra mắt. Dải ở giữa là tất cả những gì chạy chưa tới sáu tháng.'),
        'conc_title': 'Mức tập trung',
        'conc_note': ('Tỷ lệ mỗi tháng do mười chuỗi lớn nhất đảm nhận. Giảm nghĩa là lịch đang '
                      'dựa vào nhiều chuỗi hơn.'),
        'conc_now': 'mười chuỗi lớn nhất, {month}',
        'conc_start': 'lúc ban đầu',
        'conc_distinct': 'chuỗi khác nhau, {month}',
        'surv_title': 'Cái mới có trụ lại không?',
        'surv_note': ('Trong các chuỗi ra mắt trong một tháng, tỷ lệ vẫn còn chạy sau chín mươi '
                      'ngày. Những tháng quá gần để kết luận, hoặc có dưới bốn chuỗi ra mắt, '
                      'không được tính.'),
        'surv_avg': 'trung bình',
        'surv_judged': 'chuỗi ra mắt được tính',
        'surv_kept': 'vẫn tiếp tục',
        'trend_alt': '{title}: từ {first} vào {m0} đến {last} vào {m1}.',

        'most_title': 'Diễn ra nhiều nhất từ trước đến nay',
        'most_note': '25 chuỗi diễn ra nhiều lần nhất kể từ ngày mở cửa.',

        'method_title': 'Cách tính',
        'method_note': ('Mọi mục trên lịch của REALITY trong khoảng thời gian này: Google Calendar '
                        'trước 8.6.26, và nguồn sự kiện công khai của webapp từ đó đến nay. Những '
                        'mục không phải sự kiện (happy hour, ngày đóng cửa, sự kiện bị huỷ) và các '
                        'mục trùng lặp được bỏ ra, còn các tiêu đề khác nhau của cùng một chuỗi '
                        'được tính là chuỗi đó.'),
        'method_period': 'Khoảng thời gian',
        'method_raw': 'Mục trên lịch',
        'method_excluded': 'Bỏ ra vì không phải sự kiện',
        'method_dupes': 'Mục trùng lặp đã bỏ',
        'method_unique': 'Sự kiện được tính',
        'method_series': 'Chuỗi và sự kiện một lần khác nhau',
        'method_recurring': 'Chuỗi đã diễn ra từ ba lần trở lên',

        'week_summary': 'Tất cả sự kiện trong bảy ngày qua ({n} sự kiện)',

        'per_day': 'Số sự kiện mỗi ngày',
        'fold_days': 'Theo từng ngày',
        'fold_series': 'Tất cả {n} chuỗi',
        'n_series': '{n} chuỗi',
        'fold_close': 'Đóng',

        'footer_method': (
            'Đếm từ lịch của chính REALITY: Google Calendar trước 8.6.26, và nguồn sự kiện '
            'công khai của webapp từ đó đến nay. Tiệc riêng có trong tổng số nhưng không '
            'được nêu tên ở đây.'),
        'footer_updated': 'Cập nhật hằng tuần. Số liệu tính đến {d}.',
        'footer_data': 'Cùng số liệu, dạng dữ liệu',

        'dataset_name': 'Sự kiện tại REALITY, qua những con số',
        'dataset_description': (
            'Số liệu hằng tuần về các sự kiện tại REALITY, 86 Mai Thúc Lân, Đà Nẵng, kể từ '
            'ngày mở cửa 26.5.25: tổng số, số sự kiện trong 30 ngày gần nhất, các chuỗi đang '
            'diễn ra và sự kiện theo thể loại.'),

        'days': {'Monday': 'Thứ 2', 'Tuesday': 'Thứ 3', 'Wednesday': 'Thứ 4',
                 'Thursday': 'Thứ 5', 'Friday': 'Thứ 6', 'Saturday': 'Thứ 7',
                 'Sunday': 'Chủ nhật'},
        'days_short': {'Monday': 'T2', 'Tuesday': 'T3', 'Wednesday': 'T4',
                       'Thursday': 'T5', 'Friday': 'T6', 'Saturday': 'T7', 'Sunday': 'CN'},
        'months_short': ['Th1', 'Th2', 'Th3', 'Th4', 'Th5', 'Th6',
                         'Th7', 'Th8', 'Th9', 'Th10', 'Th11', 'Th12'],
    },
}

# Strings that were on the PR's first version (25.11.26) and are unchanged keep their keys;
# the PR lists which Vietnamese lines are new in this version.


def t(locale, key, **kw):
    s = STRINGS.get(locale, {}).get(key)
    if s is None:
        s = STRINGS['en'][key]
    return s.format(**kw) if kw else s
